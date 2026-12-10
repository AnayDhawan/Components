# Live Fetch - how to pull a showpiece component at build time

The skill stores *pointers*, not code. The real component is fetched when you build, so it stays current. Three methods, most→least reliable.

## 1. Registry CLI (preferred)

Most code libraries publish a shadcn registry. Run the entry's `ref` - always the full registry URL form, not the namespaced short form (`@aceternity/<name>` etc. requires the namespace to be pre-registered in the user's project `components.json`, which fails cold on a fresh project - see [#14](https://github.com/AnayDhawan/Components/issues/14)):

```bash
npx shadcn@latest add "https://ui.aceternity.com/registry/macbook-scroll.json"
npx shadcn@latest add "https://magicui.design/r/marquee.json"
npx shadcn@latest add "https://www.cult-ui.com/r/<name>.json"
# community registry by full URL:
npx shadcn@latest add "https://21st.dev/r/<author>/<name>"
```

- Resolves files + registry deps automatically into the project's components dir.
- **Show the user the command first** - it writes files and may install packages.
- Requires the project to be shadcn-initialised (`components.json` at project root, `cn()` util). If not, run `npx shadcn@latest init` first.
- If a URL 404s, the library may have renamed the slug - open the library `site`, copy the current command, retry.

### 1b. 21st.dev: the API-key path (opt-in)

21st.dev's registry is auth-gated. Unauthenticated requests return **HTTP 403**:

```json
{"error":"Authentication required","reason":"authentication_required",
 "component":{"name":"matrix-text","author":"kokonutd",
              "url":"/@kokonutd/components/matrix-text"}}
```

Useful detail: the error body still names the component and its **public page path**,
which is exactly what the WebFetch/Playwright fallback needs. A 403 here is not a
dead ref.

`scripts/health-check.py` re-derives this page URL from the 403 body for every
page-fetch-form 21st.dev entry and diffs it against the hand-typed URL in `ref`,
reporting `drifted` in `health-report.md` § 21st.dev page-fetch URLs if the
component's author/page path changed upstream since the entry was added.

**How auth actually works.** 21st.dev issues API keys at
[21st.dev/settings/api-keys](https://21st.dev/settings/api-keys) (keys from the old
Magic console were reset and no longer work). The key is sent as an **`x-api-key`
header**. Two documented consumers:

- **Their MCP server**: `https://21st.dev/api/mcp` with `{"x-api-key": "<key>"}`,
  set up via `npx @21st-dev/cli@latest install <client> --api-key <key>`, or the
  `API_KEY_21ST` env var. This is a component *search/generation* surface for
  agents, not a plain file fetch.
- **shadcn CLI 3.0+ namespaced registries**: the only way to `add` from 21st.dev
  directly. It needs the namespace declared in the *user's project*
  `components.json`, with the key read from the environment, never hardcoded:

  ```jsonc
  {
    "registries": {
      "@21st": {
        "url": "https://21st.dev/r/{name}",
        "headers": { "x-api-key": "${API_KEY_21ST}" }
      }
    }
  }
  ```
  ```bash
  npx shadcn@latest add @21st/kokonutd/matrix-text
  ```

**The `registry_alt` field.** An entry whose `ref` points at a mirror instead of
its `library`'s own registry (as these three do) records that fact in an optional
`registry_alt` string on the entry, e.g.:

```jsonc
"registry_alt": "author's own open registry; 21st.dev page: https://21st.dev/@kokonutd/components/matrix-text"
```

It's free text, not a structured object: a short reason the `ref` isn't the
library's usual registry, plus the equivalent page URL on that library's site
(useful for verifying the component or its license against the original
listing). `library` still names the library the component conceptually belongs
to for matching/licensing purposes even when `ref` fetches from elsewhere.

**When to prefer it, and when not to.** Default to the fallbacks. The API-key path
requires the user to hold an account, export a secret, and pre-register a namespace
in their project, which breaks the cold-start property every other entry in this
repo has: a fresh shadcn project can fetch any of them with one command and no
config (the reason [#14](https://github.com/AnayDhawan/Components/issues/14) forced
full registry URLs over namespaced shorthand). So:

| Situation | Use |
|---|---|
| Curated entry with a `registry_alt` mirror (kokonutui.com) | The mirror. Open, no auth, no config. It is what the entry's `ref` already points at. |
| Curated entry with no mirror | Method 2/3 on the public page URL in the entry's `ref`. |
| User wants something from the wider 21st.dev catalogue, and already has a key | The `@21st` namespace above. Confirm they have a key before suggesting it. |
| User has no 21st.dev account | Do not send them to sign up. Match the effect to another library instead. |

### 1c. Registry item JSON, placed by hand (`registry_item`)

Every Svelte Bits variant (`frameworks.svelte`) uses this. Its registry JSON is fine, but every CLI tried puts the file in the wrong place, because the items' `target` paths start with SvelteKit's `$lib/` alias ([#66](https://github.com/AnayDhawan/Components/issues/66)):

- `npx shadcn@latest add <url>` writes a literal `src/$lib/...` directory.
- `npx shadcn-svelte@latest add <url>` nests it: `src/lib/components/$lib/components/...`.
- `npx jsrepo add` writes `./$lib/...` at the project root, with or without a `paths` mapping.

So do the placement yourself:

1. GET `fetch.url`. It is a shadcn registry-item JSON.
2. For each `files[]` entry, write `content` to `target`, replacing a leading `$lib/` with `src/lib/`. Import the placed file through the project's own alias: `#lib/...` on current SvelteKit, which removed `$lib` and fails the build on it, or `$lib/...` on older versions. A relative path works on both.
3. Install the item's `dependencies[]` plus the entry's `deps`.

`scripts/smoke-test.mjs --framework svelte --all-variants` runs these exact steps in CI and builds the result.

## 2. WebFetch the component page (fallback)

When there's no registry, or you only need to read code:

1. `WebFetch` the component's docs page (the `site` + component slug).
2. Extract the code block(s) - usually a single `.tsx` plus a Tailwind snippet.
3. Write the file(s) into the project; install the `deps` listed in the entry.
4. Wire any required Tailwind config (keyframes/animations some components need).

Limit: JS-heavy pages may hide code behind tabs; WebFetch (markdown conversion) can miss it. Then use method 3.

## 3. Playwright (last resort)

Use the `playwright` skill to open the page, click the code tab / copy button, and read the rendered source. Heavier; only when WebFetch fails to surface the code.

## Known registry issues

Upstream registries break in ways that are not this repo's data going stale. The
entries below stay in `components.json` as-is (this repo is pointer-only and never
vendors code); this section records the workaround so an agent hitting the failure
knows it is expected and what to do instead.

None open. `components.json` `known_issues[]` is the machine-readable list; add a
subsection here whenever a record goes in.

The cult-ui.com challenge block (#31, Vercel Attack Challenge Mode answering every
non-browser client with HTTP 429) ended by 2026-11-05. On 2026-12-10 `npx shadcn`
installed and built cult-ui items in a fresh project again, so its six showpieces
are plain registry refs once more (#91).

## After fetching (always)

- Install deps: most need `motion` (framer-motion). Note: many libs migrated import from `framer-motion` to `motion/react` - match what the fetched code imports. See `references/dependencies.md` for the full React/Tailwind/shadcn CLI/peer-dep version matrix.
- Tailwind: some components need custom keyframes/animation in `tailwind.config` - the registry adds these automatically; manual copy does not, so add them.
- Adapt: brand tokens + `prefers-reduced-motion` + responsive (see `adaptation.md`).
- Verify: component compiles and renders in the live app before handing off.

## Safety

- Registry installs execute package installs and write code. Show the command, prefer official registry URLs (`magicui.design`, `ui.aceternity.com`, `cult-ui.com`, `reactbits.dev`, `kokonutui.com`) - every first-party host in `components.json`'s `code_libraries[]`.
- Treat arbitrary `https://<unknown>/r/...` registry URLs as untrusted - review the source before running.
- Verify license for anything that will ship publicly (21st.dev is per-component).
