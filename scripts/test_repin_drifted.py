#!/usr/bin/env python3
"""Tests for repin-drifted.py (#109). Run from the repo root:

    python3 -m unittest discover -s scripts -p "test_*.py"
"""

import importlib.util
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

_spec = importlib.util.spec_from_file_location("repin_drifted", os.path.join(HERE, "repin-drifted.py"))
repin = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(repin)

LINK = "https://github.com/DavidHDev/react-bits/compare/56feec37ec53...HEAD"
REPORT = {
    "targets": [
        {"label": "reactbits/hyperspeed", "entry": "hyperspeed", "framework": "react", "status": "drifted",
         "detail": f"changed upstream since the 2026-11-05 pin; review {LINK} then run scripts/pin-registry.py"},
        {"label": "vue-bits/hyperspeed [vue]", "entry": "hyperspeed", "framework": "vue", "status": "drifted",
         "detail": "changed upstream; review https://github.com/DavidHDev/vue-bits/compare/ae58...HEAD then run x"},
        {"label": "magicui/marquee", "entry": "marquee", "framework": "react", "status": "ok", "detail": "200"},
        {"label": "21st.dev/x", "entry": "x", "framework": "react", "status": "dead", "detail": "HTTP 404"},
    ]
}


class RepinDriftedTests(unittest.TestCase):
    def test_lists_each_drifted_entry_once(self):
        self.assertEqual(repin.entry_names(repin.drifted_targets(REPORT)), ["hyperspeed"])

    def test_body_carries_every_compare_link(self):
        body = repin.pr_body(repin.drifted_targets(REPORT))
        self.assertIn(LINK, body)
        self.assertIn("vue-bits/compare/ae58...HEAD", body)
        self.assertNotIn("marquee", body)

    def test_nothing_drifted_prints_nothing_and_writes_no_body(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "r.json")
            body = os.path.join(d, "body.md")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"targets": [REPORT["targets"][2]]}, f)
            self.assertEqual(repin.main(["--report", path, "--body", body]), 0)
            self.assertFalse(os.path.exists(body))


if __name__ == "__main__":
    unittest.main()
