#!/usr/bin/env python3
"""Tests for the page-fetch code hash (#99). Run from the repo root:

    python3 -m unittest discover -s scripts -p "test_*.py"
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from registry_pin import extract_page_code, page_code_sha256  # noqa: E402

PAGE = """<html><body class="__className_a1b2c3"><div id="radix-:r5:">
<pre class="css-1x2y3z"><code><span class="tok">import</span> { Hero } <span>from</span> &quot;@/components/ui/hero&quot;;

export default function Demo() {   
  return &lt;Hero id=":R1a2:" /&gt;;
}
</code></pre></div></body></html>"""


class PageCodeHashTests(unittest.TestCase):
    def test_extracts_the_code_an_agent_would_copy(self):
        code = extract_page_code(PAGE)
        self.assertIn('import { Hero } from "@/components/ui/hero";', code)
        self.assertIn("return <Hero", code)
        self.assertNotIn("<span", code)

    def test_two_renders_of_an_unchanged_page_hash_the_same(self):
        rerender = (
            PAGE.replace("__className_a1b2c3", "__className_ffee99")
            .replace("radix-:r5:", "radix-:r9:")
            .replace("css-1x2y3z", "css-9q8w7e")
            .replace(":R1a2:", ":R7zz:")
            .replace("() {   ", "() {")
            .replace("\n<pre", "\n\n\n<pre")
        )
        self.assertEqual(page_code_sha256(PAGE), page_code_sha256(rerender))

    def test_a_code_change_changes_the_hash(self):
        changed = PAGE.replace("return &lt;Hero", "return &lt;Hero title=&quot;x&quot;")
        self.assertNotEqual(page_code_sha256(PAGE), page_code_sha256(changed))

    def test_a_page_with_no_code_block_is_an_error(self):
        with self.assertRaises(ValueError):
            extract_page_code("<html><p>no code here</p></html>")


if __name__ == "__main__":
    unittest.main()
