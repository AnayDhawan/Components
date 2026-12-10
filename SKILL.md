---
name: components
description: Use when building a frontend and the user wants a distinctive / animated / "wow" UI element in React + Tailwind - e.g. a laptop-opening-on-scroll, 3D tilt card, spotlight hero, animated beams/background, marquee, bento grid, interactive globe, meteor/particle background, shimmer button, or scroll/reveal motion. Fetches the showpiece component LIVE at build time from code libraries (Aceternity, Magic UI, Cult UI, ReactBits, 21st.dev) via their shadcn registry command (or WebFetch fallback), then adapts it to brand tokens. Also covers plain components (button, form, modal, table, etc.) as a fallback. Triggers on "make it pop", "something flashy", "animated [X]", "like [cool site]", "build a [showpiece] section". NOT for non-React stacks. Inspiration galleries (Dribbble/godly) are visual reference only - never code.
---

# components

**Fetch flashy, proven, animated React+Tailwind components LIVE from code libraries instead of hand-writing complex motion.** User describes an effect → match it → pull the real component at build time → adapt to brand.

## What this is

- **PRIMARY: showpiece live-fetch.** Distinctive/animated components (laptop scroll, 3D card, beams, globe, marquee...) fetched live from code libraries via registry CLI / WebFetch.
- **FALLBACK: plain components.** Standard button/form/modal/table when no "wow" is asked.
- **SOURCE layer only.** After placing the component, hand off final polish/distinctiveness to `impeccable` / `frontend-design` **if installed** - both are optional sibling skills, not dependencies of this repo. See `references/handoff.md` for what to do when neither is available.
- **Galleries ≠ code.** Dribbble, godly.website, Awwwards = visual reference ONLY. Never fetch components from them.
- **Layout curation.** `layouts[]` are pre-composed arrangements (web sections or video beat patterns). `TASTE.md` is the required-reading standard for picking or building one - read it before selecting a layout.

## When NOT to use a showpiece

Most UI is plain, and plain UI should stay plain. Reach for `fallback_basic[]` (or the project's existing components) instead of a showpiece when:

- **A form or a single input.** Sign-in, checkout, settings, search boxes: no shimmer border, no animated beam. Use the `form` and `button` fallbacks and spend the effort on labels and validation.
- **A data table, list, or dashboard grid.** People scan these; motion slows scanning. Use the `data-table` or `dashboard-stat-cards` fallback.
- **A modal, dialog, sheet, or dropdown.** Use the Radix-backed `modal` (or `tabs`) fallback so focus trapping and Esc-to-close work. A showpiece wrapper adds nothing and often breaks them.
- **A generic "make this button nicer" request.** That is token and spacing work on the existing button, not a `shimmer-button` fetch. Only use a showpiece button when the user asks for an effect by name ("shimmer", "glowing border") or for the one hero CTA.
- **A view that already has a showpiece.** One per view (§ 5b in `references/adaptation.md`). A second hero effect on the same screen is noise.

If the user did not describe an effect, motion, or a "wow" moment, assume the plain path.

## Decision flow

```
user wants a UI component (React + Tailwind)?
├─ is it a distinctive / animated / "wow" effect?
│   ├─ YES (primary path):
│   │   1. match the described effect → showpiece[] entry (name or aliases)
│   │   2. no direct match → search code_libraries[] live for the effect
│   │      (WebFetch the library's components page, find the closest)
│   │   3. FETCH LIVE (see references/live-fetch.md):
│   │      - preferred: run the entry's `ref` registry command
│   │        e.g. `npx shadcn@latest add "https://ui.aceternity.com/registry/macbook-scroll.json"`
│   │      - fallback: WebFetch / Playwright the page, extract the code
│   │   4. install listed `deps` (usually `motion` = framer-motion)
│   │   5. ADAPT: brand tokens + prefers-reduced-motion + responsive
│   │      (references/adaptation.md)
│   │   6. hand off polish → impeccable / frontend-design (optional, if installed)
│   └─ NO → fallback_basic[]: standard component, adapt to tokens.
```

## How to fetch live

1. Read `components.json`. Find the `showpiece` entry by name/alias, else pick a `code_libraries` source and search it live.
2. **Target project is Vue or Svelte, not React?** Check whether the matched entry has a `frameworks.vue` / `frameworks.svelte` object. If it does, use *its* `ref`/`fetch`/`library`/`license`/`deps` instead of the entry's top-level (React) ones - the rest of this flow is unchanged. If it doesn't, say so; don't improvise a port. Coverage today: all 9 ReactBits entries have both Vue (Vue Bits) and Svelte (Svelte Bits) variants; the Aceternity and Magic UI entries with a verified Inspira UI equivalent have Vue variants. Everything else is React-only.
3. **Show the user the registry command before running it** (it pulls code into their project).
4. Run `ref`. If `fetch.method` is `registry_item` (every Svelte Bits variant), `ref` is not a command: run `npx components-skill@latest fetch <name> --framework svelte --dry-run`, show the user the plan, then run it without `--dry-run`. It GETs `fetch.url`, writes each `files[].content` to its `target` with a leading `$lib/` resolved to `src/lib/`, never overwrites without `--force`, and prints the `dependencies[]` to install. Without the CLI, do those steps by hand; no shadcn-family CLI places those files correctly (#66). If the registry shorthand fails (library changed it), open the `site` page, confirm the current command, retry. Last resort: WebFetch the page and write the code manually. (`ref` is the display form of the entry's `fetch` object; if you are writing tooling, read `fetch.url` / `fetch.cli` and never parse the command string.)
5. Install `deps`. Most need `motion` (framer-motion). 3D globe needs `cobe`; wavy bg needs `simplex-noise`. **`deps` is not optional detail**: it records peer dependencies the registry item itself does not declare, and the component will not compile without them (every Inspira UI variant needs `@inspira-ui/plugins` for `cn()`, which its registry JSON omits).
6. Adapt (mandatory - never raw): map demo colors to brand tokens, wrap motion in `prefers-reduced-motion`, check mobile.
7. Verify it compiles + renders (`npx components-skill@latest verify <file>` checks colors against the project's tokens, the reduced-motion guard, a project-context typecheck, and a smoke-render in one go; add `--upstream <fetched-file>` to catch accessibility markup the adaptation dropped), then hand off to a quality skill if one is installed
   (`references/handoff.md`). Otherwise the adapted component is already the final output.

## Rules

- **Live-fetch from code libraries only.** `showpiece` + `code_libraries` are curated *pointers*; the actual code is fetched at build time so it stays current.
- **Galleries are visual-ref only** - no code lives there.
- **Never paste raw.** Adapt tokens + motion + responsive every time.
- **Respect motion accessibility.** Every animated component honors `prefers-reduced-motion`.
- **Check license per source.** Magic UI / Cult UI / ReactBits = MIT. Aceternity = free personal+commercial (verify). 21st.dev = per-component, verify before shipping; its registry endpoint also needs a 21st.dev account/API key, so use each entry's open-mirror `ref` or the page-fetch path.
- **Safety:** registry commands run code installs - show the command, prefer official namespaces, don't blindly run unknown-registry URLs.

## Troubleshooting (fetch failed?)

Registries change. Recover in this order - never leave the user stuck:

1. **Command 404 / "unknown registry"** → open the entry's `site` page, confirm the current command, retry. Make sure `shadcn@latest` is used (not an old pinned version).
2. **Still failing** → WebFetch the component's docs page, extract the code block, write the file(s) manually, install the listed `deps`.
3. **Code is behind JS/tabs** → use the `playwright` skill to read the rendered code panel.
4. **Network/registry down** → fall back to the closest `fallback_basic` entry or a hand-composed version, and tell the user the showpiece source is unreachable. Do not block the build on a dead registry.

> **No vendoring, by design:** `components` ships pointers only and never bundles upstream code, so when an upstream is unreachable the showpiece is temporarily unavailable. Degrade gracefully per step 4 (closest `fallback_basic`, or hand-compose) rather than erroring out. Staying pointer-only keeps the skill permanently clear of any redistribution licensing.

## Limitations

- **Primarily React + Tailwind**, and the target project must already be `shadcn`-initialised
  (has `components.json` + a registry-aware `npx shadcn` setup). Vue and Svelte support is
  narrow and per-entry, not general: see step 2 of "How to fetch live" for which showpieces
  carry a verified `frameworks.vue` / `frameworks.svelte` variant. Everything else, and
  plain HTML, is React-only.
- **No vendoring.** Showpieces are pointers fetched live; if an upstream registry endpoint
  changes or goes down, that showpiece is temporarily unavailable (see Troubleshooting)
  rather than silently served from a stale local copy.
- **21st.dev** entries route around the official registry (which needs an account/API key)
  via open mirrors or page-fetch - slightly more fragile than a direct `npx shadcn` call.
- **License compliance is per-source, not blanket.** `components.json` records each entry's
  license, but verifying it's still accurate before commercial redistribution is on the user
  (see [Sources & licenses](README.md#sources--licenses) / `ATTRIBUTION.md`).
- **Not a design-quality skill.** It sources and adapts a component; it doesn't judge whether
  the result fits the page's visual system - that's `impeccable` / `frontend-design`'s job.

## Maintenance

`showpiece`/`code_libraries` are pointers, so they rot slowly. Quarterly: confirm registry namespaces + library sites still resolve. Update `ref` patterns if a library changes its CLI. See `CONTRIBUTING.md`.
