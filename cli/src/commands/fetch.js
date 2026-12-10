import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

import { loadRegistry } from "./search.js";

/**
 * `components-skill fetch <name> --framework svelte`: place a `registry_item`
 * ref's files for you (#107).
 *
 * Svelte Bits variants use `fetch.method: "registry_item"` (#66) because no
 * CLI places their `$lib/`-rooted targets correctly. This does the same thing
 * scripts/smoke-test.mjs's Svelte path does: GET `fetch.url`, write each
 * `files[].content` to its target with the leading `$lib/` resolved to
 * `src/lib/`, and print `dependencies[]` to install. It shows the whole plan
 * before writing, never overwrites an existing file without `--force`, and
 * `--dry-run` writes nothing.
 */

/** Resolve a registry `$lib/...` target to a project-relative path, or throw. */
export function localPath(target) {
  if (typeof target !== "string" || !target.startsWith("$lib/")) {
    throw new Error(`file target '${target}' is not $lib/-rooted; only that shape is placed automatically`);
  }
  const rel = target.replace(/^\$lib\//, "src/lib/");
  // Registry content is data from the network: a target that climbs out of
  // src/lib/ never gets written, whatever the registry says.
  const parts = rel.split("/");
  if (isAbsolute(rel) || parts.includes("..") || parts.includes("") || /[\\:]/.test(rel)) {
    throw new Error(`file target '${target}' does not stay inside src/lib/`);
  }
  return rel;
}

/** The entry (or its framework variant) and its fetch spec, or a clear error. */
export function resolveRef(data, name, framework = "svelte") {
  const entry = (data.showpiece || []).find((e) => e.name === name);
  if (!entry) throw new Error(`No showpiece named '${name}'. Try \`components-skill search ${name}\`.`);
  const holder = framework === "react" ? entry : entry.frameworks?.[framework];
  if (!holder) {
    const have = ["react", ...Object.keys(entry.frameworks || {})].join(", ");
    throw new Error(`'${name}' has no ${framework} variant (it has: ${have})`);
  }
  const spec = holder.fetch;
  if (!spec || spec.method !== "registry_item") {
    throw new Error(
      `'${name}' (${framework}) is fetched with method '${spec?.method}', not 'registry_item'. Run its ref instead:\n  ${holder.ref}`,
    );
  }
  let url;
  try {
    url = new URL(spec.url);
  } catch {
    throw new Error(`fetch.url is unparseable: ${spec.url}`);
  }
  if (url.protocol !== "https:") throw new Error(`fetch.url is not https: ${url.href}`);
  return { entry, holder, url };
}

export async function fetchItem(name, opts = {}) {
  if (!name) throw new Error("fetch needs a showpiece name, e.g. `components-skill fetch blur-text --framework svelte`");
  const framework = (opts.framework || "svelte").toLowerCase();
  const data = opts.registry || loadRegistry();
  const { url } = resolveRef(data, name, framework);
  const root = resolve(opts.cwd || process.cwd(), opts.project || ".");
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`not a directory: ${root}`);

  const get = opts.fetchImpl || globalThis.fetch;
  const res = await get(url.href);
  if (!res.ok) throw new Error(`GET ${url.href} -> HTTP ${res.status}`);
  let item;
  try {
    item = await res.json();
  } catch {
    throw new Error(`${url.href} did not return registry-item JSON`);
  }
  const raw = Array.isArray(item?.files) ? item.files.filter((f) => typeof f?.content === "string") : [];
  if (!raw.length) throw new Error(`${url.href} has no files[] with content`);

  const files = raw.map((f) => {
    const path = localPath(f.target);
    const abs = join(root, ...path.split("/"));
    return { target: f.target, path, abs, bytes: Buffer.byteLength(f.content), exists: existsSync(abs), content: f.content };
  });
  const dependencies = Array.isArray(item.dependencies) ? item.dependencies.filter((d) => typeof d === "string") : [];
  const blocked = files.filter((f) => f.exists && !opts.force);

  const plan = {
    name,
    framework,
    url: url.href,
    root,
    files: files.map(({ target, path, bytes, exists }) => ({ target, path, bytes, exists })),
    dependencies,
    dryRun: Boolean(opts.dryRun),
    written: [],
    refused: blocked.map((f) => f.path),
  };
  if (opts.dryRun || blocked.length) return plan;

  for (const f of files) {
    mkdirSync(dirname(f.abs), { recursive: true });
    writeFileSync(f.abs, f.content);
    plan.written.push(f.path);
  }
  return plan;
}

/** npm-installable names: registries list both `three` and `three@^0.184.0`; keep the pinned one. */
export function installList(deps) {
  const byName = new Map();
  for (const d of deps) {
    const nameOnly = d.startsWith("@") ? `@${d.slice(1).split("@")[0]}` : d.split("@")[0];
    if (!byName.has(nameOnly) || d.includes("@", 1)) byName.set(nameOnly, d);
  }
  return [...byName.values()];
}

export function formatFetch(plan) {
  const lines = [`${plan.name} (${plan.framework}) from ${plan.url}`, `into ${plan.root}`, ""];
  for (const f of plan.files) {
    const note = f.exists ? (plan.refused.includes(f.path) ? "  exists, NOT overwritten" : "  exists, overwritten") : "";
    lines.push(`  ${f.path}  (${f.bytes} bytes)${note}`);
  }
  const deps = installList(plan.dependencies);
  lines.push("");
  lines.push(deps.length ? `Install: npm install ${deps.join(" ")}` : "No dependencies to install.");
  lines.push("");
  if (plan.dryRun) lines.push("Dry run: nothing was written. Drop --dry-run to place the files.");
  else if (plan.refused.length) lines.push(`${plan.refused.length} file(s) already exist; nothing was written. Re-run with --force to overwrite.`);
  else lines.push(`${plan.written.length} file(s) written. Import them by relative path or your $lib / #lib alias.`);
  return lines.join("\n");
}

