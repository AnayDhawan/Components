# Adding a showpiece entry, step by step

This walks through one real addition, `border-beam` from Magic UI (added in #86), from "I found a nice effect" to an open pull request. Follow the same steps for your own entry. The rules behind each step live in [CONTRIBUTING.md](../CONTRIBUTING.md); this page is the worked example.

You need Python 3, Node 20+, and git. A `GITHUB_TOKEN` helps with step 6 but is optional.

## 1. Check it is not already there

Search by what the effect does, not just its name:

```bash
cd cli && npm ci && npm run build && cd ..
node cli/bin/components-skill.js search "border light"
node cli/bin/components-skill.js search beam
```

`beam` returns `background-beams` and `animated-beam`, which are different effects (a section background and a line between two nodes). A light running around a card's border is not covered, so it is worth adding. If your search finds the same effect under another name, add an alias to that entry instead of a new one.

## 2. Confirm the source is fetchable and licensed

The entry must point at a registry that serves real registry JSON. Open the URL, or:

```bash
curl -s https://magicui.design/r/border-beam.json | python3 -m json.tool | head -20
```

You should see `"name": "border-beam"`, a `files[]` array with code in it, and `"dependencies": ["motion"]`. An HTML page, a 404, or an empty `files[]` means it is not fetchable this way.

Check the license on the library's own repo, not a blog post. Magic UI is MIT. The source libraries and their licenses are listed in `code_libraries[]` in `components.json` and in [ATTRIBUTION.md](../ATTRIBUTION.md).

## 3. Write the entry

Add an object to `showpiece[]` in `components.json`, next to the other entries from the same library:

```json
{
  "name": "border-beam",
  "aliases": ["glowing border", "traveling border light", "animated card outline"],
  "effect": "a beam of light travels around the border of its container",
  "library": "magicui",
  "fetch": { "method": "registry_cli", "cli": "shadcn", "url": "https://magicui.design/r/border-beam.json" },
  "ref": "npx shadcn@latest add \"https://magicui.design/r/border-beam.json\"",
  "license": "MIT",
  "deps": ["motion"]
}
```

What each field is for:

- `name`: kebab-case, unique. Usually the upstream name.
- `aliases`: how a person would describe the effect without knowing its name. This is what matching runs on, so write two to four real phrasings ("glowing border"), not synonyms of the name.
- `effect`: one line on what you see.
- `library`: must already exist in `code_libraries[]`.
- `fetch`: what tooling reads. Use the full registry URL, never a namespaced shorthand like `@magicui/border-beam` (it fails on a fresh project).
- `ref`: what a person reads. For `registry_cli` it must be exactly `npx <cli>@latest add "<url>"`, built from `fetch`.
- `deps`: peer packages the project needs, as a list. Copy the registry's `dependencies`, and add anything the code imports that the registry forgot.

Leave `fetch.pin` out. A script writes it in step 6.

## 4. Validate the data

```bash
python3 scripts/validate.py
python3 -m unittest discover -s scripts -p "test_*.py"
```

`validate.py` should print `OK` with one more showpiece than before. The common failures and their fixes:

- `ref does not match fetch`: retype `ref` from `fetch` exactly, including the escaped quotes.
- `alias '...' is claimed by 2 showpieces`: another entry already uses that phrase; pick a different one.
- `library '...' is not in code_libraries[]`: check the spelling against `code_libraries[]`.

The unit test `test_every_pinnable_ref_is_pinned` fails until step 6. That is expected.

## 5. Prove it installs and builds

```bash
node scripts/smoke-test.mjs --only border-beam
```

This creates a fresh Vite + React + TypeScript + Tailwind project in a temp folder, runs your `ref`, installs `deps`, renders the component, and builds. You want:

```
PASS  magicui/border-beam
```

A `FAIL` with a TypeScript error means the upstream file does not build in a strict project. If the only error is an unused variable (TS6133), see `NEEDS_RELAXED_STRICTNESS` in `scripts/smoke-test.mjs`. Anything else is a real problem: add a `note` telling agents the one-line fix, or pick a different component.

## 6. Pin it

```bash
GITHUB_TOKEN=... python3 scripts/pin-registry.py --only border-beam
```

This records which upstream commit your entry was verified against (`fetch.pin`), so the weekly health check can report when upstream changes it. You should see `pin    border-beam: magicuidesign/magicui@<sha>`. Run step 4 again; everything passes now.

## 7. Add the README row

Add one line to the showpiece table in `README.md`, under the same library:

```
| Light beam around a border | magicui | `npx shadcn@latest add "https://magicui.design/r/border-beam.json"` | MIT |
```

## 8. Open the pull request

Commit `components.json` and `README.md` together, then open a PR and fill in the template's checklist. CI runs `validate.py` and the smoke test on exactly the entries your PR added or changed, and posts the results as a comment. A green run plus a filled checklist is everything a reviewer needs.

If your entry is a Vue or Svelte port of an existing effect, the same steps apply to a `frameworks.vue` or `frameworks.svelte` object on that entry instead of a new one. That object carries its own `library`, `fetch`, `ref`, `license` and `deps`, and inherits the rest; the Rules section of CONTRIBUTING.md covers it, and the Svelte Bits entries show the `registry_item` form.
