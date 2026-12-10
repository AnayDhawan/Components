import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { extractTokens } from "./tokens.js";

/**
 * `components-skill verify <file>`: check an adapted component after it has
 * been fetched and placed in someone else's project.
 *
 * scripts/smoke-test.mjs proves a registry ref builds in a throwaway project.
 * That is the one place adaptation has not happened yet. This runs against
 * the file an agent actually adapted, in the project it landed in, and checks
 * the parts of references/adaptation.md that can be checked mechanically.
 *
 * Each check returns { name, status, summary, ... } where status is one of
 * pass | fail | warn | skip. Only fail sets a non-zero exit code: a check that
 * cannot run in this project (no TypeScript installed, say) is a skip, said
 * out loud, never a silent pass.
 */

export const CHECKS = ["colors", "motion", "a11y", "typecheck", "render"];

const SOURCE_EXTS = new Set([".tsx", ".ts", ".jsx", ".js", ".mjs", ".vue", ".svelte"]);

export function frameworkOf(file) {
  const ext = extname(file).toLowerCase();
  if (ext === ".vue") return "vue";
  if (ext === ".svelte") return "svelte";
  return "react";
}

/**
 * Comments are where a demo's color notes and issue links live ("#123",
 * "was bg-zinc-900"), and none of them reach the page. Blank them out, keeping
 * every newline and column, so findings still point at the real line.
 */
export function blankComments(text) {
  const keepShape = (m) => m.replace(/[^\n]/g, " ");
  let out = text.replace(/\/\*[\s\S]*?\*\//g, keepShape).replace(/<!--[\s\S]*?-->/g, keepShape);
  // A `//` after `:` is a URL (https://), not a comment.
  out = out.replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, lead) => lead + keepShape(m.slice(lead.length)));
  return out;
}

// Tailwind's default palette, the thing adaptation.md § 1 says must not
// survive: "Never leave `bg-zinc-900` / `text-black/50` literals from a demo."
const PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOR_UTILS =
  "bg|text|border|border-[trblxyse]|ring|ring-offset|outline|divide|from|via|to|fill|stroke|shadow|decoration|placeholder|caret|accent";
const PALETTE_CLASS = new RegExp(
  `(?<![\\w-])(?:[a-z0-9-]+:)*(?:${COLOR_UTILS})-(?:(?:${PALETTE})-(?:50|[1-9]00|950)|black|white)(?:\\/\\d{1,3})?(?![\\w-])`,
  "g",
);
// 3, 4, 6, or 8 hex digits. Not after `&` (an HTML entity like &#123;) or a
// word character, so ids and entities stay out of it.
const HEX = /(?<![\w&#/])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;

/** A line containing this marker is skipped by the color scan. */
export const IGNORE_MARKER = "verify-ignore";

/** #abc -> #aabbcc, #abcd -> #aabbccdd, lowercased; anything else -> null. */
export function normalizeHex(value) {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(value).trim());
  if (!m) return null;
  let h = m[1].toLowerCase();
  if (h.length <= 4) h = h.replace(/./g, (c) => c + c);
  if (h.length === 8 && h.endsWith("ff")) h = h.slice(0, 6);
  return `#${h}`;
}

/**
 * hex value -> token names, from extractTokens() output: :root / @theme
 * custom properties (light and dark) and tailwind.config colors. Only literal
 * hex values can be compared; oklch() and var() chains are left out.
 */
export function tokenHexIndex(tokens) {
  const index = new Map();
  if (!tokens) return index;
  const add = (name, value) => {
    const hex = normalizeHex(value);
    if (!hex) return;
    if (!index.has(hex)) index.set(hex, []);
    if (!index.get(hex).includes(name)) index.get(hex).push(name);
  };
  for (const scope of [tokens.light, tokens.dark]) for (const [k, v] of Object.entries(scope || {})) add(`--${k}`, v);
  for (const [k, v] of Object.entries(tokens.tailwindConfigColors || {})) add(k, v);
  return index;
}

/**
 * Check 2 of #65: hardcoded hex colors and Tailwind default-palette classes
 * that should have been mapped onto the project's tokens.
 *
 * Given the project's tokens (extractTokens()), a hex literal whose value is
 * one of them is reported as "use the token instead" (kind `token`, naming
 * it), not as a stray demo color (#95): the color is right, the spelling is
 * not. A literal that maps onto no token is a leftover from the demo. Either
 * way it is a finding; the fix for a real exception is a `verify-ignore`
 * comment on that line, which also documents it.
 */
export function checkColors(text, tokens = null) {
  const rawLines = text.split("\n");
  const lines = blankComments(text).split("\n");
  const index = tokenHexIndex(tokens);
  const findings = [];
  lines.forEach((line, i) => {
    if (rawLines[i].includes(IGNORE_MARKER)) return;
    for (const [re, kind] of [
      [HEX, "hex"],
      [PALETTE_CLASS, "palette"],
    ]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line))) {
        const f = { line: i + 1, column: m.index + 1, match: m[0], kind };
        const names = kind === "hex" ? index.get(normalizeHex(m[0])) : null;
        if (names) {
          f.kind = "token";
          f.token = names[0];
          f.hint = `use ${names[0].startsWith("--") ? `var(${names[0]})` : names[0]} instead`;
        }
        findings.push(f);
      }
    }
  });
  findings.sort((a, b) => a.line - b.line || a.column - b.column);
  const tokenHits = findings.filter((f) => f.kind === "token").length;
  const stray = findings.length - tokenHits;
  const parts = [];
  if (stray) parts.push(`${stray} hardcoded color(s) left from the demo; map them onto the project's tokens (adaptation.md § 1)`);
  if (tokenHits) parts.push(`${tokenHits} literal(s) equal to a project token; use the token instead`);
  return {
    name: "colors",
    status: findings.length ? "fail" : "pass",
    summary: findings.length ? parts.join("; ") : "no hardcoded hex or default-palette color classes",
    findings,
  };
}

// Accessibility markup adaptation.md § 4 says to keep: aria-* attributes,
// role, alt, and the sr-only utility. Attribute names are matched in JSX,
// Vue, and Svelte spellings (aria-label=, :aria-label=, aria-label={...}).
const A11Y_ATTR = /(?<![\w-])(?::|v-bind:)?(aria-[a-z]+|role|alt)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{)/g;
const SR_ONLY = /(?<![\w-])sr-only(?![\w-])/g;

/** Multiset of a11y markers in `text`: "aria-label", 'role="dialog"', "alt", "sr-only". */
export function a11yMarkers(text) {
  const code = blankComments(text);
  const counts = new Map();
  const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1);
  for (const m of code.matchAll(A11Y_ATTR)) {
    const value = m[2] ?? m[3];
    // role="dialog" vs role="button" is a real difference; a dynamic role is just "role".
    bump(m[1] === "role" && value ? `role="${value}"` : m[1]);
  }
  for (const _ of code.matchAll(SR_ONLY)) bump("sr-only");
  return counts;
}

/**
 * #110: accessibility markup the adaptation stripped. Compares the adapted
 * file against the fetched upstream file (`--upstream`) and reports every
 * aria-*, role, alt, and sr-only the upstream has more of than the adapted
 * file. Extra markup in the adapted file is fine. Skipped without --upstream,
 * since there is nothing to compare against.
 */
export function checkA11y(text, upstreamText) {
  if (upstreamText === null || upstreamText === undefined) {
    return { name: "a11y", status: "skip", summary: "pass --upstream <fetched-file> to compare accessibility markup" };
  }
  const before = a11yMarkers(upstreamText);
  const after = a11yMarkers(text);
  const missing = [];
  for (const [k, n] of before) {
    const lost = n - (after.get(k) || 0);
    if (lost > 0) missing.push(lost > 1 ? `${k} (${lost} of ${n})` : k);
  }
  return missing.length
    ? {
        name: "a11y",
        status: "fail",
        summary: `${missing.length} kind(s) of accessibility markup in the upstream file are gone; keep focus handling, aria, and labels (adaptation.md § 4)`,
        errors: missing.map((k) => `missing: ${k}`),
      }
    : { name: "a11y", status: "pass", summary: `every aria-*, role, alt, and sr-only from the upstream file is still there (${before.size} kind(s))` };
}

// The guards adaptation.md § 5b names, plus each framework's own spelling:
// motion's <MotionConfig reducedMotion="user">, VueUse's
// usePreferredReducedMotion, and Svelte 5's prefersReducedMotion.
const MOTION_GUARD =
  /useReducedMotion|usePreferredReducedMotion|prefersReducedMotion|prefers-reduced-motion|motion-reduce:|motion-safe:|reducedMotion\s*[=:]/;

/**
 * Check 3 of #65: the adapted file honours prefers-reduced-motion.
 * smoke-test.mjs runs the same detection as a warning on upstream code, which
 * nobody here wrote. On an adapted file it is the first checklist item in
 * adaptation.md, so here it is a hard check.
 */
export function checkMotion(text) {
  const code = blankComments(text);
  const m = MOTION_GUARD.exec(code);
  if (m) {
    const line = code.slice(0, m.index).split("\n").length;
    return { name: "motion", status: "pass", summary: `reduced-motion guard found (${m[0].trim()}, line ${line})` };
  }
  return {
    name: "motion",
    status: "fail",
    summary:
      "no reduced-motion guard: add useReducedMotion(), a motion-reduce: / motion-safe: variant, or a " +
      "prefers-reduced-motion media query (adaptation.md § 5b)",
  };
}

/** The nearest directory at or above `start` holding a package.json. */
export function findProjectRoot(start) {
  const pkg = findUp(start, "package.json");
  return pkg ? dirname(pkg) : null;
}

/** Resolve a package from the target project, never from this CLI's own install. */
function resolveFromProject(projectRoot, spec) {
  try {
    return createRequire(join(projectRoot, "package.json")).resolve(spec);
  } catch {
    return null;
  }
}

/** Absolute path to a package's bin script, as installed in the project. */
function projectBin(projectRoot, pkgName, binName = pkgName) {
  const pkgJson = resolveFromProject(projectRoot, `${pkgName}/package.json`);
  if (!pkgJson) return null;
  const pkg = JSON.parse(readFileSync(pkgJson, "utf8"));
  const rel = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.[binName];
  return rel ? join(dirname(pkgJson), rel) : null;
}

/** tsconfig files are JSONC: comments and trailing commas are allowed. */
export function readJsonc(path) {
  const text = readFileSync(path, "utf8")
    .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str ?? "")
    .replace(/,(\s*[}\]])/g, "$1");
  return JSON.parse(text);
}

const posix = (p) => p.split(sep).join("/");
const samePath = (a, b) =>
  process.platform === "win32" ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b);

/**
 * The tsconfig that actually governs `file`. A Vite-style root tsconfig.json
 * is a solution file (`files: []` plus `references`), and checking against it
 * checks nothing, so follow the references to the one whose `include` covers
 * the file. Matching is by include prefix, not full glob semantics, which is
 * enough to tell tsconfig.app.json ("src") from tsconfig.node.json
 * ("vite.config.ts").
 */
export function governingTsconfig(file, projectRoot) {
  const top = findUp(dirname(file), "tsconfig.json", projectRoot);
  if (!top) return null;
  let cfg;
  try {
    cfg = readJsonc(top);
  } catch {
    return top;
  }
  const refs = Array.isArray(cfg.references) ? cfg.references : [];
  if (!refs.length || (Array.isArray(cfg.files) ? cfg.files.length : cfg.include)) return top;

  const covers = (configPath) => {
    let c;
    try {
      c = readJsonc(configPath);
    } catch {
      return false;
    }
    const rel = posix(relative(dirname(configPath), file));
    const patterns = c.include ?? (c.files ? [] : ["**/*"]);
    const listed = (c.files ?? []).some((f) => samePath(resolve(dirname(configPath), f), file));
    return listed || patterns.some((p) => rel.startsWith(posix(p).split("*")[0].replace(/\/$/, "")));
  };
  for (const ref of refs) {
    let p = resolve(dirname(top), ref.path);
    if (existsSync(p) && statSync(p).isDirectory()) p = join(p, "tsconfig.json");
    if (existsSync(p) && covers(p)) return p;
  }
  return top;
}

/**
 * Typecheck one file against the config that governs it, with that config's
 * own paths, types, and strictness. A throwaway config next to it `extends`
 * it and narrows `files` to the one component: relative paths in the base
 * resolve exactly as they do for the project's real build, and the check
 * covers the file plus whatever it imports, not the whole project. Removed
 * afterwards whatever happens.
 */
function runTscLike(bin, tsconfig, file, projectRoot) {
  const dir = dirname(tsconfig);
  const temp = join(dir, `.components-verify-${randomBytes(4).toString("hex")}.json`);
  writeFileSync(
    temp,
    JSON.stringify({
      extends: `./${basename(tsconfig)}`,
      compilerOptions: { noEmit: true, composite: false, incremental: false, declaration: false, emitDeclarationOnly: false },
      files: [posix(relative(dir, file))],
      include: [],
    }),
  );
  try {
    const r = spawnSync(process.execPath, [bin, "-p", temp, "--pretty", "false"], {
      cwd: dir,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    const out = `${r.stdout || ""}${r.stderr || ""}`;
    const diag = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/gm;
    const inFile = [];
    let elsewhere = 0;
    let m;
    while ((m = diag.exec(out))) {
      const where = isAbsolute(m[1]) ? m[1] : resolve(dir, m[1]);
      if (samePath(where, file)) inFile.push(`${m[2]}:${m[3]}  ${m[4]} ${m[5]}`);
      else elsewhere++;
    }
    // tsc failed without a single parseable diagnostic: a config error or a
    // crash, reported as such rather than as a clean pass.
    if (r.status !== 0 && !inFile.length && !elsewhere) {
      return { errors: [], elsewhere: 0, broken: out.trim().split("\n").slice(-5).join("\n") || `exit ${r.status}` };
    }
    return { errors: inFile, elsewhere };
  } finally {
    rmSync(temp, { force: true });
  }
}

function runSvelteCheck(bin, file, projectRoot) {
  const r = spawnSync(process.execPath, [bin, "--workspace", projectRoot, "--output", "machine", "--threshold", "error"], {
    cwd: projectRoot,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  const out = r.stdout || "";
  const errors = [];
  let elsewhere = 0;
  for (const line of out.split("\n")) {
    const m = /^\d+ ERROR "(.+?)" (\d+):(\d+) "(.*)"$/.exec(line.trim());
    if (!m) continue;
    if (samePath(resolve(projectRoot, m[1]), file)) errors.push(`${m[2]}:${m[3]}  ${m[4]}`);
    else elsewhere++;
  }
  if (r.status !== 0 && !errors.length && !elsewhere && !/COMPLETED/.test(out)) {
    return { errors: [], elsewhere: 0, broken: `${out}${r.stderr || ""}`.trim().split("\n").slice(-5).join("\n") };
  }
  return { errors, elsewhere };
}

/**
 * Check 1 of #65: typecheck the file in the project it landed in, with the
 * project's own compiler (typescript, vue-tsc, or svelte-check). A plain .js
 * or .jsx file with no tsconfig is a skip, since there is nothing to check it
 * against.
 */
export function checkTypes(file, projectRoot) {
  const framework = frameworkOf(file);
  const result = (status, summary, extra = {}) => ({ name: "typecheck", status, summary, ...extra });

  let outcome;
  let tool;
  if (framework === "svelte") {
    const bin = projectBin(projectRoot, "svelte-check");
    if (!bin) return result("skip", "svelte-check is not installed in this project");
    tool = "svelte-check";
    outcome = runSvelteCheck(bin, file, projectRoot);
  } else {
    const tsconfig = governingTsconfig(file, projectRoot);
    if (!tsconfig) return result("skip", "no tsconfig.json between the file and the project root");
    const bin =
      framework === "vue" ? projectBin(projectRoot, "vue-tsc") : projectBin(projectRoot, "typescript", "tsc");
    if (!bin) {
      return result("skip", `${framework === "vue" ? "vue-tsc" : "typescript"} is not installed in this project`);
    }
    tool = `${framework === "vue" ? "vue-tsc" : "tsc"} -p ${posix(relative(projectRoot, tsconfig))}`;
    outcome = runTscLike(bin, tsconfig, file, projectRoot);
  }

  if (outcome.broken) return result("fail", `${tool} did not run cleanly:\n${outcome.broken}`, { tool });
  const note = outcome.elsewhere ? `; ${outcome.elsewhere} error(s) in other files, not counted` : "";
  return outcome.errors.length
    ? result("fail", `${outcome.errors.length} type error(s) in this file (${tool})${note}`, { tool, errors: outcome.errors })
    : result("pass", `no type errors in this file (${tool})${note}`, { tool });
}

// Rendering in Node reaches these only when a component touches the browser
// during render rather than in an effect. That breaks SSR (Next.js server
// components, any prerender) but is fine in a client-only app, so it is a
// warning, not a failure.
const BROWSER_GLOBALS =
  /\b(window|document|navigator|localStorage|sessionStorage|matchMedia|requestAnimationFrame|HTMLElement|ResizeObserver|IntersectionObserver|MutationObserver|getComputedStyle|WebGLRenderingContext)\b is not defined/;

const isComponent = (v) => typeof v === "function" || (v && typeof v === "object" && ("$$typeof" in v || "render" in v || "setup" in v || "template" in v));

function pascal(name) {
  return name
    .replace(/\.[^.]+$/, "")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join("");
}

/**
 * Which export to render: --export when given, else the default export, else
 * the one named after the file (marquee.tsx -> Marquee), else the first
 * PascalCase component export. Sub-components that only work inside a parent
 * (CardItem inside CardContainer) are why this picks one instead of all.
 */
export function pickExport(mod, file, wanted) {
  const names = Object.keys(mod).filter((k) => isComponent(mod[k]));
  if (wanted) return names.includes(wanted) ? wanted : null;
  if (names.includes("default")) return "default";
  const byFile = pascal(basename(file));
  const ci = names.find((n) => n.toLowerCase() === byFile.toLowerCase());
  if (ci) return ci;
  return names.find((n) => /^[A-Z]/.test(n)) ?? null;
}

const ASSET_LOADERS = {
  ".css": "empty",
  ".svg": "dataurl",
  ".png": "dataurl",
  ".jpg": "dataurl",
  ".jpeg": "dataurl",
  ".gif": "dataurl",
  ".webp": "dataurl",
  ".woff": "empty",
  ".woff2": "empty",
};

/**
 * Bundle `file` with its local imports and tsconfig paths resolved and the
 * framework runtime left external, written under node_modules/.cache in the
 * project so those external imports resolve to the project's own copies.
 * Returns { out } or { error: <result> }; `cleanup()` removes both files.
 */
async function bundleForRender(file, projectRoot, { external, plugins = [] }) {
  const req = createRequire(join(projectRoot, "package.json"));
  const esbuild = req("esbuild");
  const cache = join(projectRoot, "node_modules", ".cache", "components-skill-verify");
  mkdirSync(cache, { recursive: true });
  const id = randomBytes(4).toString("hex");
  const stub = join(cache, `entry-${id}.mjs`);
  const out = join(cache, `render-${id}.mjs`);
  const cleanup = () => {
    rmSync(stub, { force: true });
    rmSync(out, { force: true });
  };
  writeFileSync(stub, `import * as M from ${JSON.stringify(posix(file))};\nexport default M;\n`);
  try {
    await esbuild.build({
      entryPoints: [stub],
      outfile: out,
      bundle: true,
      format: "esm",
      platform: "node",
      jsx: "automatic",
      absWorkingDir: projectRoot,
      tsconfig: governingTsconfig(file, projectRoot) ?? undefined,
      external,
      plugins,
      loader: ASSET_LOADERS,
      define: { "process.env.NODE_ENV": '"production"' },
      // CommonJS dependencies inside an ESM bundle still call require().
      banner: { js: 'import { createRequire as __cvr } from "node:module"; const require = __cvr(import.meta.url);' },
      logLevel: "silent",
    });
  } catch (e) {
    cleanup();
    const msgs = (e.errors || []).slice(0, 5).map((x) => `${x.location ? `${x.location.file}:${x.location.line}: ` : ""}${x.text}`);
    return { error: { status: "fail", summary: "could not bundle the file for rendering", errors: msgs.length ? msgs : [String(e.message || e)] } };
  }
  return { out, cleanup };
}

/** Import the bundle and pick the export, or return a result explaining why not. */
async function loadExport(out, file, opts) {
  let mod;
  try {
    mod = (await import(pathToFileURL(out).href)).default;
  } catch (e) {
    const msg = String(e?.message || e);
    if (BROWSER_GLOBALS.test(msg)) {
      return { early: { status: "warn", summary: `module touches the browser at import time (${msg}); fine client-side, breaks SSR` } };
    }
    return { early: { status: "fail", summary: `importing the bundled file threw: ${msg}` } };
  }
  const name = pickExport(mod, file, opts.export);
  if (!name) {
    return {
      early: { status: opts.export ? "fail" : "skip", summary: opts.export ? `no component export named '${opts.export}'` : "no component export found" },
    };
  }
  return { mod, name, label: name === "default" ? "default export" : `<${name} />` };
}

function parseProps(opts, base = {}) {
  if (!opts.props) return base;
  try {
    return { ...base, ...JSON.parse(opts.props) };
  } catch (e) {
    throw new Error(`--props must be a JSON object: ${e.message}`, { cause: e });
  }
}

/** esbuild plugin compiling .vue SFCs with the project's own vue/compiler-sfc. */
function vuePlugin(compiler) {
  return {
    name: "components-verify-vue",
    setup(build) {
      build.onLoad({ filter: /\.vue$/ }, (args) => {
        const src = readFileSync(args.path, "utf8");
        const { descriptor, errors } = compiler.parse(src, { filename: args.path });
        if (errors.length) return { errors: errors.map((e) => ({ text: String(e.message || e) })) };
        const id = randomBytes(4).toString("hex");
        const lang = (descriptor.scriptSetup || descriptor.script)?.lang;
        let code = "const __sfc__ = {};";
        if (descriptor.script || descriptor.scriptSetup) {
          code = compiler.compileScript(descriptor, { id, inlineTemplate: Boolean(descriptor.scriptSetup), genDefaultAs: "__sfc__" }).content;
        }
        if (!descriptor.scriptSetup && descriptor.template) {
          const t = compiler.compileTemplate({
            source: descriptor.template.content,
            filename: args.path,
            id,
            compilerOptions: { isTS: lang === "ts" },
          });
          if (t.errors.length) return { errors: t.errors.map((e) => ({ text: String(e.message || e) })) };
          code += `\n${t.code.replace(/export function render/, "function __render")}\n__sfc__.render = __render;`;
        }
        code += "\nexport default __sfc__;";
        return { contents: code, loader: lang === "ts" || lang === "tsx" ? "ts" : "js", resolveDir: dirname(args.path) };
      });
    },
  };
}

/** esbuild plugin compiling .svelte files with the project's own svelte/compiler, for the server. */
function sveltePlugin(compiler, major) {
  return {
    name: "components-verify-svelte",
    setup(build) {
      build.onLoad({ filter: /\.svelte$/ }, (args) => {
        const src = readFileSync(args.path, "utf8");
        try {
          const r = compiler.compile(src, { filename: args.path, generate: major >= 5 ? "server" : "ssr", ...(major >= 5 ? {} : { format: "esm" }) });
          return { contents: r.js.code, loader: "js", resolveDir: dirname(args.path) };
        } catch (e) {
          return { errors: [{ text: `svelte compile: ${String(e.message || e)}` }] };
        }
      });
    },
  };
}

async function renderVue(file, projectRoot, opts, result) {
  const sfc = resolveFromProject(projectRoot, "vue/compiler-sfc");
  const ssr = resolveFromProject(projectRoot, "vue/server-renderer");
  if (!resolveFromProject(projectRoot, "esbuild") || !sfc || !ssr) {
    return result("skip", "vue (with vue/compiler-sfc and vue/server-renderer) and esbuild must be installed in this project");
  }
  const req = createRequire(join(projectRoot, "package.json"));
  const b = await bundleForRender(file, projectRoot, { external: ["vue", "vue/*", "@vue/*"], plugins: [vuePlugin(req("vue/compiler-sfc"))] });
  if (b.error) return result(b.error.status, b.error.summary, { errors: b.error.errors });
  try {
    const loaded = await loadExport(b.out, file, opts);
    if (loaded.early) return result(loaded.early.status, loaded.early.summary);
    const { createSSRApp, h } = req("vue");
    const { renderToString } = req("vue/server-renderer");
    const props = parseProps(opts);
    const app = createSSRApp({ render: () => h(loaded.mod[loaded.name], props) });
    try {
      const html = await renderToString(app);
      return result("pass", `${loaded.label} rendered without throwing (${html.length} chars of HTML, @vue/server-renderer)`, { export: loaded.name });
    } catch (e) {
      const msg = String(e?.message || e);
      if (BROWSER_GLOBALS.test(msg)) return result("warn", `${loaded.label} touches the browser during render (${msg}); fine client-side, breaks SSR`);
      return result("fail", `${loaded.label} threw while rendering: ${msg}`, { export: loaded.name });
    }
  } finally {
    b.cleanup();
  }
}

async function renderSvelte(file, projectRoot, opts, result) {
  const compilerPath = resolveFromProject(projectRoot, "svelte/compiler");
  const pkgPath = resolveFromProject(projectRoot, "svelte/package.json");
  if (!resolveFromProject(projectRoot, "esbuild") || !compilerPath || !pkgPath) {
    return result("skip", "svelte and esbuild must be installed in this project");
  }
  const major = Number.parseInt(JSON.parse(readFileSync(pkgPath, "utf8")).version, 10);
  const compilerMod = await import(pathToFileURL(compilerPath).href);
  // svelte/compiler resolves to a CommonJS build under require conditions.
  const compiler = typeof compilerMod.compile === "function" ? compilerMod : compilerMod.default;
  const b = await bundleForRender(file, projectRoot, { external: ["svelte", "svelte/*"], plugins: [sveltePlugin(compiler, major)] });
  if (b.error) return result(b.error.status, b.error.summary, { errors: b.error.errors });
  try {
    const loaded = await loadExport(b.out, file, opts);
    if (loaded.early) return result(loaded.early.status, loaded.early.summary);
    const props = parseProps(opts);
    const Comp = loaded.mod[loaded.name];
    try {
      let html;
      if (major >= 5) {
        const server = await import(pathToFileURL(resolveFromProject(projectRoot, "svelte/server")).href);
        html = server.render(Comp, { props }).body;
      } else {
        html = Comp.render(props).html;
      }
      return result("pass", `${loaded.label} rendered without throwing (${html.length} chars of HTML, svelte ${major} server render)`, { export: loaded.name });
    } catch (e) {
      const msg = String(e?.message || e);
      if (BROWSER_GLOBALS.test(msg)) return result("warn", `${loaded.label} touches the browser during render (${msg}); fine client-side, breaks SSR`);
      return result("fail", `${loaded.label} threw while rendering: ${msg}`, { export: loaded.name });
    }
  } finally {
    b.cleanup();
  }
}

/**
 * #97: mount the React bundle with react-dom/client under the project's own
 * happy-dom or jsdom, flush effects, unmount. Server rendering runs every
 * component function but no useEffect, and most showpieces do their real work
 * in effects (canvas setup, observers, motion), so a crash there only shows up
 * here. Runs in a child process so the DOM globals never leak into this one.
 * Returns null when neither DOM library is installed.
 */
function mountReact(out, file, projectRoot, opts, props) {
  const dom = resolveFromProject(projectRoot, "happy-dom") ? "happy-dom" : resolveFromProject(projectRoot, "jsdom") ? "jsdom" : null;
  if (!dom) return null;
  if (!resolveFromProject(projectRoot, "react-dom/client")) return { ok: false, dom, errors: ["react-dom/client is not resolvable"] };
  const script = join(dirname(out), `mount-${randomBytes(4).toString("hex")}.mjs`);
  writeFileSync(
    script,
    `import { createRequire } from "node:module";
const req = createRequire(${JSON.stringify(join(projectRoot, "package.json"))});
const errors = [];
const report = (r) => { process.stdout.write("\\n@@VERIFY_MOUNT@@" + JSON.stringify(r) + "\\n"); };
process.on("uncaughtException", (e) => errors.push(String(e && e.message || e)));
process.on("unhandledRejection", (e) => errors.push(String(e && e.message || e)));
let win;
if (${JSON.stringify(dom)} === "happy-dom") {
  const { Window } = req("happy-dom");
  win = new Window({ url: "http://localhost/", width: 1280, height: 800 });
} else {
  const { JSDOM } = req("jsdom");
  win = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true }).window;
}
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis) continue;
  try { globalThis[key] = win[key]; } catch {}
}
for (const key of ["window", "self", "document", "navigator", "location", "HTMLElement", "Element", "Node", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "matchMedia"]) {
  const value = key === "window" || key === "self" ? win : win[key];
  if (value === undefined) continue;
  try { Object.defineProperty(globalThis, key, { value: typeof value === "function" && key !== "HTMLElement" && key !== "Element" && key !== "Node" ? value.bind(win) : value, configurable: true, writable: true }); } catch {}
}
win.addEventListener("error", (e) => errors.push(String(e.error && e.error.message || e.message)));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
console.error = () => {};
console.warn = () => {};
try {
  const mod = (await import(${JSON.stringify(pathToFileURL(out).href)})).default;
  const Comp = mod[${JSON.stringify(opts.exportName)}];
  const React = req("react");
  const { createRoot } = req("react-dom/client");
  const act = React.act || req("react-dom/test-utils").act;
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(React.createElement(Comp, ${JSON.stringify(props)})); });
  await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
  const size = el.innerHTML.length;
  await act(async () => { root.unmount(); });
  report({ ok: errors.length === 0, errors, size });
} catch (e) {
  report({ ok: false, errors: [String(e && e.message || e), ...errors] });
}
setTimeout(() => process.exit(0), 50);
`,
  );
  try {
    const r = spawnSync(process.execPath, [script], { cwd: projectRoot, encoding: "utf8", timeout: 60_000, maxBuffer: 16 * 1024 * 1024 });
    const line = (r.stdout || "").split("\n").find((l) => l.startsWith("@@VERIFY_MOUNT@@"));
    if (!line) {
      const tail = `${r.stderr || ""}${r.stdout || ""}`.trim().split("\n").slice(-3).join(" ");
      return { ok: false, dom, errors: [r.error ? String(r.error.message) : `mount process ended without a result${tail ? `: ${tail}` : ""}`] };
    }
    return { ...JSON.parse(line.slice("@@VERIFY_MOUNT@@".length)), dom };
  } finally {
    rmSync(script, { force: true });
  }
}

/**
 * Check 4 of #65: render the component and confirm it does not throw, with
 * the project's own toolchain.
 *
 * React: bundled with the project's esbuild and rendered with
 * react-dom/server, which runs every component function but no effects.
 * `--mount` (#97) also mounts it with react-dom/client under the project's
 * happy-dom or jsdom and flushes effects, skipped when neither is installed.
 * Vue (#96): the SFC is compiled with the project's vue/compiler-sfc and
 * rendered with vue/server-renderer. Svelte (#96): compiled for the server
 * with the project's svelte/compiler and rendered with svelte/server.
 */
export async function checkRender(file, projectRoot, opts = {}) {
  const result = (status, summary, extra = {}) => ({ name: "render", status, summary, ...extra });
  const framework = frameworkOf(file);
  if (framework === "vue") return renderVue(file, projectRoot, opts, result);
  if (framework === "svelte") return renderSvelte(file, projectRoot, opts, result);

  const esbuildPath = resolveFromProject(projectRoot, "esbuild");
  const reactPath = resolveFromProject(projectRoot, "react");
  const serverPath = resolveFromProject(projectRoot, "react-dom/server");
  const missing = [!esbuildPath && "esbuild", !reactPath && "react", !serverPath && "react-dom"].filter(Boolean);
  if (missing.length) return result("skip", `${missing.join(", ")} not installed in this project`);

  const props = parseProps(opts, { children: "components-skill verify" });
  const b = await bundleForRender(file, projectRoot, { external: ["react", "react/*", "react-dom", "react-dom/*"] });
  if (b.error) return result(b.error.status, b.error.summary, { errors: b.error.errors });

  try {
    const req = createRequire(join(projectRoot, "package.json"));
    const loaded = await loadExport(b.out, file, opts);
    let ssr;
    let exportName = loaded.name;
    if (loaded.early) {
      ssr = result(loaded.early.status, loaded.early.summary);
      // A module that needs the browser at import time can still mount fine.
      if (!(opts.mount && loaded.early.status === "warn")) return ssr;
      exportName = opts.export || "default";
    } else {
      const React = req("react");
      const { renderToString } = req("react-dom/server");
      try {
        const html = renderToString(React.createElement(loaded.mod[loaded.name], props));
        ssr = result("pass", `${loaded.label} rendered without throwing (${html.length} chars of HTML)`, { export: loaded.name });
      } catch (e) {
        const msg = String(e?.message || e);
        if (BROWSER_GLOBALS.test(msg)) {
          ssr = result("warn", `${loaded.label} touches the browser during render (${msg}); fine client-side, breaks SSR`, { export: loaded.name });
        } else {
          return result("fail", `${loaded.label} threw while rendering: ${msg}`, {
            export: loaded.name,
            errors: ["pass required props with --props '{\"text\":\"Hi\"}' if the throw is a missing prop"],
          });
        }
      }
    }
    if (!opts.mount) return ssr;

    const m = mountReact(b.out, file, projectRoot, { ...opts, exportName }, props);
    if (!m) return { ...ssr, summary: `${ssr.summary}; --mount skipped: install happy-dom or jsdom in this project to run effects` };
    if (!m.ok) {
      return result("fail", `mounting with react-dom/client under ${m.dom} threw once effects ran`, { export: exportName, errors: m.errors.slice(0, 5) });
    }
    return result(ssr.status, `${ssr.summary}; mounted under ${m.dom} with effects flushed and unmounted cleanly`, { export: exportName });
  } finally {
    b.cleanup();
  }
}

/** Parse `--skip a,b` into a Set, rejecting names that are not checks. */
export function parseSkip(value, known = CHECKS) {
  const out = new Set();
  for (const s of (value || "").split(",").map((x) => x.trim()).filter(Boolean)) {
    if (!known.includes(s)) throw new Error(`Unknown check '${s}' in --skip. Expected one of: ${known.join(", ")}`);
    out.add(s);
  }
  return out;
}

export async function verify(file, opts = {}) {
  if (!file) throw new Error("verify needs a file, e.g. `components-skill verify src/components/ui/marquee.tsx`");
  const abs = resolve(opts.cwd || process.cwd(), file);
  if (!existsSync(abs) || !statSync(abs).isFile()) throw new Error(`not a file: ${abs}`);
  if (!SOURCE_EXTS.has(extname(abs).toLowerCase())) {
    throw new Error(`verify reads component source (${[...SOURCE_EXTS].join(", ")}), got ${extname(abs) || "no extension"}`);
  }

  const skip = parseSkip(opts.skip);
  const text = readFileSync(abs, "utf8");
  const projectRoot = opts.project ? resolve(opts.cwd || process.cwd(), opts.project) : findProjectRoot(dirname(abs));
  const checks = [];
  const run = async (name, fn) => {
    if (skip.has(name)) return checks.push({ name, status: "skip", summary: "skipped with --skip" });
    checks.push(await fn());
  };

  let tokens = null;
  if (projectRoot && !skip.has("colors")) {
    try {
      tokens = extractTokens(projectRoot);
    } catch {
      tokens = null; // no token source: every literal is reported as a stray color
    }
  }
  let upstreamText = null;
  if (opts.upstream) {
    const up = resolve(opts.cwd || process.cwd(), opts.upstream);
    if (!existsSync(up) || !statSync(up).isFile()) throw new Error(`--upstream is not a file: ${up}`);
    upstreamText = readFileSync(up, "utf8");
  }

  await run("colors", () => checkColors(text, tokens));
  await run("motion", () => checkMotion(text));
  await run("a11y", () => checkA11y(text, upstreamText));
  const noProject = { status: "skip", summary: "no package.json above the file; pass --project <dir>" };
  await run("typecheck", () => (projectRoot ? checkTypes(abs, projectRoot) : { name: "typecheck", ...noProject }));
  await run("render", () => (projectRoot ? checkRender(abs, projectRoot, opts) : { name: "render", ...noProject }));

  return {
    file: abs,
    project: projectRoot,
    framework: frameworkOf(abs),
    ok: checks.every((c) => c.status !== "fail"),
    checks,
  };
}

const MARK = { pass: "pass", fail: "FAIL", warn: "warn", skip: "skip" };

export function formatVerify(result) {
  const lines = [`verify ${result.file} (${result.framework})`];
  if (result.project) lines.push(`project ${result.project}`);
  for (const c of result.checks) lines.push(`  [${MARK[c.status]}] ${c.name.padEnd(10)} ${c.summary}`);
  for (const c of result.checks) {
    if (c.findings?.length) {
      lines.push("");
      lines.push(`${c.name}:`);
      for (const f of c.findings) lines.push(`  ${`${f.line}:${f.column}`.padEnd(8)} ${f.match}${f.hint ? `  (${f.hint})` : ""}`);
    }
    if (c.errors?.length) {
      lines.push("");
      lines.push(`${c.name}:`);
      for (const e of c.errors) lines.push(`  ${e}`);
    }
  }
  lines.push("");
  lines.push(result.ok ? "OK" : `${result.checks.filter((c) => c.status === "fail").length} check(s) failed.`);
  return lines.join("\n");
}

/** Walk up from startDir looking for `name`, stopping after stopDir if given. */
export function findUp(startDir, name, stopDir) {
  let dir = startDir;
  for (;;) {
    if (existsSync(join(dir, name))) return join(dir, name);
    if (stopDir && resolve(dir) === resolve(stopDir)) return null;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
