#!/usr/bin/env python3
"""List the entries health-check.py reported as `drifted`, for a re-pin PR (#109).

    python3 scripts/repin-drifted.py                    # one entry name per line
    python3 scripts/repin-drifted.py --body body.md     # also write the PR body

Reads health-report.json (written by scripts/health-check.py). Prints each
drifted showpiece name once, even when several of its framework variants
drifted, because `pin-registry.py --only <name>` re-pins an entry and all of
its variants together. The PR body lists every drifted target with its
compare link, so the reviewer reads the upstream change before merging.
"""

import argparse
import json
import os
import re
import sys

from _registry import ROOT

REPORT = os.path.join(ROOT, "health-report.json")
COMPARE = re.compile(r"https://github\.com/\S+/compare/\S+")


def drifted_targets(report):
    return [t for t in report.get("targets", []) if t.get("status") == "drifted" and t.get("entry")]


def entry_names(targets):
    seen = []
    for t in targets:
        if t["entry"] not in seen:
            seen.append(t["entry"])
    return seen


def pr_body(targets):
    lines = [
        "The weekly registry health check found entries whose live registry item no longer matches "
        "its `fetch.pin` receipt. This PR re-runs `scripts/pin-registry.py --only <name>` for each one.",
        "",
        "Review each upstream change before merging. Merging adopts it on purpose; closing keeps the old pin "
        "and the health issue keeps reporting the drift.",
        "",
        "| Target | Framework | Upstream change |",
        "|---|---|---|",
    ]
    for t in targets:
        m = COMPARE.search(t.get("detail") or "")
        link = m.group(0) if m else (t.get("url") or "-")
        lines.append(f"| `{t['label']}` | {t.get('framework') or 'react'} | {link} |")
    lines += [
        "",
        "An entry missing from the diff was not re-pinned: its live item and its source repo disagree "
        "(a deploy lagging or ahead of main), so there is no commit to pin yet.",
    ]
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--report", default=REPORT, help="health-report.json path")
    ap.add_argument("--body", help="write the PR body markdown here")
    args = ap.parse_args(argv)

    try:
        with open(args.report, encoding="utf-8") as f:
            report = json.load(f)
    except (OSError, ValueError) as e:
        print(f"no readable health report at {args.report}: {e}", file=sys.stderr)
        return 1

    targets = drifted_targets(report)
    for name in entry_names(targets):
        print(name)
    if args.body and targets:
        with open(args.body, "w", encoding="utf-8") as f:
            f.write(pr_body(targets))
    return 0


if __name__ == "__main__":
    sys.exit(main())
