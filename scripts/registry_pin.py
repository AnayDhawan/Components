#!/usr/bin/env python3
"""Shared helpers for fetch.pin (#64): which refs can be pinned, and the hash.

pin-registry.py writes pins, health-check.py checks them against the live
item, validate.py checks their shape. One definition of "pinnable" and one
hash function keeps the three from disagreeing about what a pin means.
"""

import hashlib
import html
import json
import posixpath
import re
import urllib.parse

PIN_METHODS = {"registry_cli", "registry_item"}


def canonical_sha256(raw):
    """sha256 of a registry item as canonical JSON (sorted keys, no whitespace).

    Hosts reformat and reorder the same item between deploys. Hashing the
    bytes would call that drift; hashing the parsed value does not.
    """
    value = json.loads(raw.decode("utf-8") if isinstance(raw, (bytes, bytearray)) else raw)
    canon = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()


def source_for(data, url):
    """The registry_source for a fetch.url's host, with the file path resolved.

    Returns {"repo", "path"} or None. registry_source lives on code_libraries[]
    entries as {"host", "repo", "dir"}; the file is the URL's last path segment,
    with ".json" added when the URL omits it (reactbits.dev/r/SplitText-TS-TW).
    """
    parsed = urllib.parse.urlparse(url)
    for lib in data.get("code_libraries", []):
        src = lib.get("registry_source")
        if src and src.get("host") == parsed.hostname:
            name = posixpath.basename(parsed.path)
            if not name.endswith(".json"):
                name += ".json"
            return {"repo": src["repo"], "path": f"{src['dir'].rstrip('/')}/{name}"}
    return None


def iter_pinnable(data, sourceless=False):
    """Yield (label, holder) for every entry or variant whose fetch can be pinned.

    holder is the dict that owns `fetch` (the showpiece itself or one of its
    framework variants). A host under known_issues[] is never pinnable: a
    receipt for content no automated client can fetch would be noise.

    By default only refs whose host has a registry_source (a GitHub repo to
    tie the pin to) are yielded. With sourceless=True, refs whose host has no
    registry_source are yielded instead: Aceternity (closed source) and
    Inspira UI (JSON generated at build). Those get a content-only pin with
    ref and path null (#98), which still makes drift loud.
    """
    blocked = {rec.get("host") for rec in data.get("known_issues", [])}
    for entry in data.get("showpiece", []):
        holders = [(entry["name"], entry)]
        holders += [(f"{entry['name']}.frameworks.{fw}", v) for fw, v in (entry.get("frameworks") or {}).items()]
        for label, holder in holders:
            fetch = holder.get("fetch") if isinstance(holder, dict) else None
            if not isinstance(fetch, dict) or fetch.get("method") not in PIN_METHODS:
                continue
            url = fetch.get("url") or ""
            if urllib.parse.urlparse(url).hostname in blocked:
                continue
            if bool(source_for(data, url)) != sourceless:
                yield label, holder


# Page-fetch entries (fetch.method "webfetch", the 21st.dev pages with no open
# registry) have no registry JSON to hash. #64 left them out because hashing a
# scraped page is noise. #99: hash only the code an agent would copy off the
# page, normalised so the noise does not count.
PAGE_PIN_METHODS = {"webfetch"}

_CODE_BLOCK = re.compile(r"<pre\b[^>]*>(.*?)</pre>", re.S | re.I)
_TAG = re.compile(r"<[^>]+>")
# Values a page regenerates per render or per deploy: React useId (":R1a2:",
# "«r3»"), Radix ids ("radix-:r5:"), CSS-module / emotion / Next font class
# hashes ("css-1x2y3z", "__className_a1b2c3", "styles_card__Xy12z").
_GENERATED = [
    re.compile(r":[rR][0-9a-zA-Z]+:"),
    re.compile(r"«[rR][0-9a-zA-Z]+»"),
    re.compile(r"\bradix-[\w:-]+"),
    re.compile(r"\bcss-[0-9a-z]{4,}\b"),
    re.compile(r"\b__(?:className|variable)_[0-9a-f]{4,}\b"),
    re.compile(r"\b(\w+)_(\w+)__[0-9A-Za-z_-]{5}\b"),
]


def extract_page_code(page):
    """Every <pre> block's text, the way an agent copies code off the page.

    Tags are dropped (syntax highlighting wraps every token in a span), HTML
    entities decoded, generated ids blanked, and whitespace normalised: each
    line right-stripped, runs of blank lines collapsed. Raises ValueError when
    the page has no code block, so a redesign that hides the code is loud.
    """
    text = page.decode("utf-8", "replace") if isinstance(page, (bytes, bytearray)) else page
    blocks = []
    for raw in _CODE_BLOCK.findall(text):
        code = html.unescape(_TAG.sub("", raw))
        for pat in _GENERATED:
            code = pat.sub("<id>", code)
        lines = [ln.rstrip() for ln in code.replace("\r\n", "\n").split("\n")]
        code = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
        if code:
            blocks.append(code)
    if not blocks:
        raise ValueError("no <pre> code block on the page")
    return "\n\n".join(blocks)


def page_code_sha256(page):
    """sha256 of extract_page_code(page)."""
    return hashlib.sha256(extract_page_code(page).encode("utf-8")).hexdigest()


def iter_page_pinnable(data):
    """Yield (label, holder) for every page-fetch entry or variant (#99)."""
    blocked = {rec.get("host") for rec in data.get("known_issues", [])}
    for entry in data.get("showpiece", []):
        holders = [(entry["name"], entry)]
        holders += [(f"{entry['name']}.frameworks.{fw}", v) for fw, v in (entry.get("frameworks") or {}).items()]
        for label, holder in holders:
            fetch = holder.get("fetch") if isinstance(holder, dict) else None
            if not isinstance(fetch, dict) or fetch.get("method") not in PAGE_PIN_METHODS:
                continue
            if urllib.parse.urlparse(fetch.get("url") or "").hostname in blocked:
                continue
            yield label, holder
