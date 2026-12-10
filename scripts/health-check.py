#!/usr/bin/env python3
"""Soft-fail registry health check.

Pings every showpiece ref and every code-library site, then writes a markdown
report. It never decides what to do about failures; the workflow does that. Run
it locally with no arguments to see the current state of the registry:

    python3 scripts/health-check.py

Exit code is 0 unless the check itself could not run. A dead upstream registry
is data, not a script failure, which is what makes this safe to schedule.
"""

import json
import os
import re
import sys
import time
from datetime import datetime, timezone
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed

from _registry import ROOT, load
from registry_pin import PAGE_PIN_METHODS, canonical_sha256, page_code_sha256

TIMEOUT = 25
DELAY = 0.4  # be a polite guest on other people's registries, per host
MAX_HOST_WORKERS = 8  # distinct hosts probed at once; within a host, still serial+DELAY


def user_agent(data=None):
    """UA naming the registry version this checkout carries, read at runtime (#93)."""
    try:
        version = (data if data is not None else load()).get("meta", {}).get("version") or "unknown"
    except (OSError, ValueError):
        version = "unknown"
    return f"components-skill-health-check/{version} (+https://github.com/AnayDhawan/Components)"


UA = user_agent()

# Upstream breakage that is already diagnosed and written up in
# references/live-fetch.md § Known registry issues. These still get probed and
# still appear in the report, but they do NOT count toward the failure total,
# because the failure total is what opens and re-opens the weekly tracking issue.
# Without this, a permanent upstream condition re-files an issue every Monday
# forever and the signal stops meaning anything.
#
# Sourced from components.json's own `known_issues[]` (host, status, why, issue)
# instead of a hand-maintained copy here - scripts/smoke-test.mjs and
# gallery/scripts/fetch-showpieces.mjs read the same array. A host only gets
# excused for the exact status documented; anything else about it is still a
# real, countable failure.
def _known_issues_by_host(data):
    return {rec["host"]: rec for rec in data.get("known_issues", [])}


def known_issue(known_issues, url, status):
    """Return the known_issues record if this exact failure is already documented."""
    if not url:
        return None
    host = urllib.parse.urlparse(url).hostname
    record = known_issues.get(host)
    if record and record["status"] == status:
        return record
    return None

# Legacy fallback only. Every showpiece entry and framework variant now carries a
# structured `fetch` object, and validate.py fails the build if one is missing or
# disagrees with `ref`, so this regex should never fire in practice. Kept so a
# hand-edited working copy mid-edit still produces a useful report instead of a
# crash, not as a supported second source of truth.
URL_RE = re.compile(r'https?://[^\s"\'<>)]+')


def target_url(entry):
    """The URL to probe for one entry or framework variant.

    Reads the structured `fetch.url` rather than re-deriving a URL from the `ref`
    command string: `ref` is a display string, and three separate consumers
    parsing it by regex is exactly the duplication #47 called out.
    """
    fetch = entry.get("fetch")
    if isinstance(fetch, dict) and fetch.get("url"):
        return fetch["url"]
    m = URL_RE.search(entry.get("ref") or "")
    return m.group(0) if m else None


# A 429 body containing any of these is Vercel's Attack Challenge Mode (a bot
# fingerprint check), not real throttling: it never clears on its own, unlike
# a rate limit, which is transient by definition. Conflating the two makes the
# weekly report imply "retry later" for a condition retrying will never fix.
CHALLENGE_MARKERS = ("Attack Challenge Mode", "_vercel_challenge", "Vercel Security Checkpoint")


def _request(url, method):
    """One HTTP request. Returns (code, body_bytes_or_None). body is only ever
    populated for GET, since that's the only method any caller needs a body
    from. Raises urllib.error.URLError / other exceptions for the caller."""
    req = urllib.request.Request(url, headers={"User-Agent": UA}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, None
    except urllib.error.HTTPError as e:
        body = None
        if method == "GET":
            try:
                body = e.read(8192)
            except Exception:  # noqa: BLE001 - body read is best-effort
                body = None
        return e.code, body


def probe(url):
    """Return (status, detail). status is one of ok / rate-limited / challenged / dead / error.

    Most checks only need the status code, so this HEADs first - a fraction of
    the bandwidth of downloading a full registry JSON or docs page just to read
    a code. Falls back to GET when a host rejects HEAD (405), and always
    re-fetches with GET on a 429 since distinguishing a bot-challenge page from
    real throttling needs the response body.
    """
    try:
        code, _ = _request(url, "HEAD")
        if code == 405:  # HEAD not allowed here; this host only answers GET
            code, _ = _request(url, "GET")
    except urllib.error.URLError as e:
        return "dead", f"{type(e.reason).__name__}: {e.reason}"
    except Exception as e:  # noqa: BLE001 - a check that crashes is a broken check
        return "error", f"{type(e).__name__}: {e}"

    if code == 429:
        try:
            _, body = _request(url, "GET")
        except Exception:  # noqa: BLE001 - fall through with no body, still report 429
            body = None
        text = (body or b"").decode("utf-8", errors="replace")
        if any(marker in text for marker in CHALLENGE_MARKERS):
            return "challenged", "HTTP 429 (bot-challenge page, not throttling)"
        # 429 with no challenge markers is upstream throttling, not a missing
        # component. Worth reporting, but a different problem from a ref that
        # no longer exists.
        return "rate-limited", "HTTP 429"

    if 200 <= code < 300:
        return "ok", f"HTTP {code}"
    return "dead", f"HTTP {code}"


# A 21st.dev showpiece entry with no working registry ref instead hand-types a
# page-fetch instruction in `ref`, e.g.:
#   fetch page https://21st.dev/@kokonutd/components/matrix-text via webfetch/playwright
# Unauthenticated 21st.dev registry requests 403, but the body already names
# the component and its public page path:
#   {"error":"Authentication required","component":{"name":"matrix-text","author":"kokonutd","url":"/@kokonutd/components/matrix-text"}}
# so the page URL a contributor hand-typed can be *checked* against what the
# registry itself reports, instead of trusted as prose that only gets updated
# when someone happens to notice a rename. See #40.
PAGE_FETCH_RE = re.compile(
    r"fetch page https://21st\.dev/(@[^/]+)/components/([^\s]+) via webfetch/playwright"
)


def derive_21st_page_url(author, name):
    """Hit the 21st.dev registry endpoint and pull the page URL out of its 403
    body. Returns (page_url, None) on success, (None, reason) otherwise."""
    registry_url = f"https://21st.dev/r/{author.lstrip('@')}/{name}"
    try:
        code, body = _request(registry_url, "GET")
    except Exception as e:  # noqa: BLE001 - report, don't crash the whole check
        return None, f"{type(e).__name__}: {e}"
    if code != 403:
        return None, f"expected HTTP 403 from registry endpoint, got {code}"
    try:
        payload = json.loads((body or b"{}").decode("utf-8", errors="replace"))
        path = payload["component"]["url"]
    except Exception as e:  # noqa: BLE001 - malformed/changed 403 body shape
        return None, f"could not parse component.url from 403 body: {e}"
    return f"https://21st.dev{path}", None


def check_21st_page_urls(data):
    """For every 21st.dev showpiece using the page-fetch ref form, verify the
    hand-typed URL still matches what the registry's own 403 body derives.
    Returns a list of (name, stored_url, status, detail)."""
    rows = []
    for entry in data.get("showpiece", []):
        m = PAGE_FETCH_RE.search(entry.get("ref") or "")
        if not m:
            continue
        author, name = m.group(1), m.group(2)
        stored_url = f"https://21st.dev/{author}/components/{name}"
        derived, err = derive_21st_page_url(author, name)
        if err:
            rows.append((entry["name"], stored_url, "unverifiable", err))
        elif derived == stored_url:
            rows.append((entry["name"], stored_url, "match", "-"))
        else:
            rows.append((entry["name"], stored_url, "drifted", f"registry now says {derived}"))
        time.sleep(DELAY)
    return rows


JSON_REPORT = os.path.join(ROOT, "health-report.json")
JSON_SCHEMA_VERSION = 1


def now_iso():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def previous_last_ok(path=JSON_REPORT):
    """(kind, label) -> last_ok_at from the report this run is replacing.

    A target that fails today keeps the date it last passed, so "last
    verified" means the last time it worked, not the last time it was
    probed. A missing or unreadable old report just means no history.
    """
    try:
        with open(path, encoding="utf-8") as f:
            old = json.load(f)
    except (OSError, ValueError):
        return {}
    return {(t.get("kind"), t.get("label")): t.get("last_ok_at") for t in old.get("targets", [])}


def write_json_report(results, counts, bad, known, known_issues, checked_at, page_url_checks):
    """health-report.json, the machine-readable twin of health-report.md.

    Schema: references/health-report-schema.md. The gallery reads it to show a
    "last verified" date per entry.
    """
    history = previous_last_ok()
    targets = []
    for kind, name, url, status, detail in results:
        when, meta = checked_at.get((kind, name), (now_iso(), {}))
        rec = known_issue(known_issues, url, status)
        last_ok = when if status == "ok" else history.get((kind, name))
        targets.append({
            "kind": kind,
            "label": name,
            "entry": meta.get("entry"),
            "library": meta.get("library"),
            "framework": meta.get("framework"),
            "url": url if url != "-" else None,
            "status": status,
            "detail": detail,
            "known_issue": rec["issue"] if rec else None,
            "pin": meta.get("pin_state"),
            "checked_at": when,
            "last_ok_at": last_ok,
        })
    payload = {
        "schema_version": JSON_SCHEMA_VERSION,
        "generated_at": now_iso(),
        "summary": {
            "targets": len(results),
            "ok": counts.get("ok", 0),
            "rate_limited": counts.get("rate-limited", 0),
            "challenged": counts.get("challenged", 0),
            "dead": counts.get("dead", 0),
            "error": counts.get("error", 0),
            "drifted": counts.get("drifted", 0),
            "needs_attention": len(bad),
            "known_issues": len(known),
        },
        "targets": targets,
        "page_urls": [
            {"entry": n, "stored_url": u, "status": st, "detail": d} for n, u, st, d in page_url_checks
        ],
    }
    with open(JSON_REPORT, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
        f.write("\n")


def fetch_body(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return r.read()


def check_pin(url, pin, detail, method=None):
    """Compare a reachable ref's live item with its fetch.pin receipt (#64).

    Returns (status, detail, pin_state). A mismatch becomes status
    `drifted`, which counts as needing attention: upstream changed what this
    showpiece resolves to since it was last verified, and that should be a
    reviewed decision, not something the registry absorbs silently.
    """
    page = method in PAGE_PIN_METHODS
    try:
        body = fetch_body(url)
        live = page_code_sha256(body) if page else canonical_sha256(body)
    except Exception as e:  # noqa: BLE001 - reachable but not readable is its own finding
        what = "has no code block" if page else "is not registry JSON"
        return "error", f"{detail}, but the body {what} ({type(e).__name__})", "unreadable"
    if live == pin["sha256"]:
        return "ok", f"{detail}, matches pin from {pin['pinned_at']}", "match"
    if not pin.get("ref"):
        # Content-only pin (#98): no source repo, so no compare link. The live
        # item is the only thing to review.
        return (
            "drifted",
            f"changed upstream since the {pin['pinned_at']} content-hash pin (no source repo); "
            f"review the live item at {url} then run scripts/pin-registry.py",
            "drifted",
        )
    repo, _, sha = pin["ref"].removeprefix("github:").partition("@")
    return (
        "drifted",
        f"changed upstream since the {pin['pinned_at']} pin; review "
        f"https://github.com/{repo}/compare/{sha[:12]}...HEAD then run scripts/pin-registry.py",
        "drifted",
    )


def main():
    data = load()
    known_issues = _known_issues_by_host(data)

    # Each target carries (kind, label, url, meta). meta is what
    # health-report.json needs to tie a result back to one registry entry and
    # framework, which the label alone only does by string convention.
    targets = []
    for entry in data.get("showpiece", []):
        ef = entry["fetch"] if isinstance(entry.get("fetch"), dict) else {}
        meta = {"entry": entry["name"], "library": entry["library"], "framework": "react", "pin": ef.get("pin"), "method": ef.get("method")}
        targets.append(("showpiece", f"{entry['library']}/{entry['name']}", target_url(entry), meta))

        # Framework variants point at entirely different registries (vue-bits,
        # svelte-bits, inspira-ui), so a React ref staying healthy says nothing
        # about them. They were unprobed while there was only the one vue pilot;
        # with a real rollout that is a blind spot the size of the rollout.
        for framework, variant in (entry.get("frameworks") or {}).items():
            label = f"{variant.get('library')}/{entry['name']} [{framework}]"
            vf = variant.get("fetch") if isinstance(variant.get("fetch"), dict) else {}
            meta = {"entry": entry["name"], "library": variant.get("library"), "framework": framework, "pin": vf.get("pin"), "method": vf.get("method")}
            targets.append(("variant", label, target_url(variant), meta))
    for lib in data.get("code_libraries", []):
        meta = {"entry": None, "library": lib["name"], "framework": None}
        if lib.get("site"):
            targets.append(("library site", lib["name"], lib["site"], meta))
        # A mirror is the host that curated entries actually resolve through when
        # the library's own registry is gated (21st.dev -> kokonutui.com). Probing
        # only the gated site would report the library healthy while the host doing
        # the real work is down, so mirrors get their own target.
        if lib.get("mirror_site"):
            targets.append(("library mirror", f"{lib['name']} mirror", lib["mirror_site"], meta))

    # All 45+ targets used to queue behind one fixed DELAY regardless of host, so
    # a slow host held up every other host's checks too. Group by host instead:
    # different hosts run concurrently, but requests to the *same* host stay
    # serial with DELAY between them, which is the actual point of being polite.
    by_host = defaultdict(list)
    for kind, name, url, meta in targets:
        host = urllib.parse.urlparse(url).hostname if url else None
        by_host[host].append((kind, name, url, meta))

    checked_at = {}

    def process_host(host_targets):
        out = []
        for kind, name, url, meta in host_targets:
            if url is None:
                out.append((kind, name, "-", "error", "no URL found in ref"))
                checked_at[(kind, name)] = (now_iso(), meta)
                continue
            status, detail = probe(url)
            pin_state = None
            if status == "ok" and meta.get("pin"):
                status, detail, pin_state = check_pin(url, meta["pin"], detail, meta.get("method"))
            out.append((kind, name, url, status, detail))
            checked_at[(kind, name)] = (now_iso(), {**meta, "pin_state": pin_state})
            flag = " (known issue)" if known_issue(known_issues, url, status) else ""
            print(f"{status:<13} {name:<40} {detail}{flag}", flush=True)
            time.sleep(DELAY)
        return out

    results = []
    with ThreadPoolExecutor(max_workers=min(MAX_HOST_WORKERS, len(by_host) or 1)) as ex:
        futures = [ex.submit(process_host, group) for group in by_host.values()]
        for f in as_completed(futures):
            results.extend(f.result())

    # Concurrency reorders completion; sort back to a stable, readable order.
    results.sort(key=lambda r: (r[0], r[1]))

    counts = Counter(r[3] for r in results)
    failing = [r for r in results if r[3] != "ok"]
    known = [r for r in failing if known_issue(known_issues, r[2], r[3])]
    bad = [r for r in failing if not known_issue(known_issues, r[2], r[3])]

    lines = [
        "# Registry health check",
        "",
        f"Checked **{len(results)}** targets: "
        f"{counts.get('ok', 0)} ok, {counts.get('rate-limited', 0)} rate-limited, "
        f"{counts.get('challenged', 0)} challenged, "
        f"{counts.get('dead', 0)} dead, {counts.get('drifted', 0)} drifted, {counts.get('error', 0)} error.",
        "",
        f"**{len(bad)}** need attention. "
        f"{len(known)} are already-documented upstream issues and are not counted.",
        "",
    ]
    if bad:
        lines += [
            "## Needs attention",
            "",
            "| Kind | Entry | Status | Detail | URL |",
            "|---|---|---|---|---|",
        ]
        for kind, name, url, status, detail in bad:
            lines.append(f"| {kind} | `{name}` | **{status}** | {detail} | {url} |")
        lines += [
            "",
            "`rate-limited` may be transient; `challenged` is a bot-detection page "
            "(e.g. Vercel Attack Challenge Mode) and will not clear on retry; `dead` "
            "means the ref no longer resolves and any user asking for that showpiece "
            "gets a failure; `drifted` means the ref still resolves but serves different "
            "content than its `fetch.pin` receipt, so review the upstream change and re-pin.",
            "",
        ]
    else:
        lines += ["Every showpiece ref and library site resolved, or is a known issue.", ""]

    if known:
        lines += [
            "## Known upstream issues (expected, not counted)",
            "",
            "Documented in `references/live-fetch.md` § Known registry issues.",
            "",
            "| Entry | Status | Tracking | Why |",
            "|---|---|---|---|",
        ]
        seen = set()
        for kind, name, url, status, detail in known:
            rec = known_issue(known_issues, url, status)
            why, issue = rec["why"], rec["issue"]
            lines.append(f"| `{name}` | {status} | #{issue} | {why if issue not in seen else 'as above'} |")
            seen.add(issue)
        lines.append("")

    page_url_checks = check_21st_page_urls(data)
    if page_url_checks:
        lines += [
            "## 21st.dev page-fetch URLs",
            "",
            "Entries with no working registry ref hand-type a page-fetch URL "
            "instead. Verified against what the registry's own 403 body reports "
            "for the component today (see #40).",
            "",
            "| Entry | Stored URL | Status | Detail |",
            "|---|---|---|---|",
        ]
        for name, stored_url, status, detail in page_url_checks:
            lines.append(f"| `{name}` | {stored_url} | **{status}** | {detail} |")
        lines.append("")

    report = "\n".join(lines) + "\n"
    with open(os.path.join(ROOT, "health-report.md"), "w", encoding="utf-8") as f:
        f.write(report)

    write_json_report(results, counts, bad, known, known_issues, checked_at, page_url_checks)

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(report)

    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as f:
            f.write(f"failures={len(bad)}\n")

    print(f"\n{len(bad)} failing target(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
