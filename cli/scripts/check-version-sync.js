#!/usr/bin/env node
/**
 * Refuse to publish a CLI whose version disagrees with components.json's
 * meta.version, or with the other places that same version string is
 * duplicated by hand (gallery/package.json, the README status badge), or whose
 * lockfiles still carry an older root version than their package.json.
 *
 * The package embeds a snapshot of components.json, so `components-skill@1.2.0`
 * claiming to be v1.2.0 while carrying v1.1.1 data is a lie that nobody can spot
 * from the outside. A lockfile left at the old version means `npm ci` and
 * `npm publish` ran against a lock nobody regenerated (#108). Wired into
 * prepublishOnly rather than prepack, so a plain `npm pack --dry-run` in CI
 * stays cheap.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = join(HERE, "..", "..");

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/** Root version(s) a v2/v3 lockfile records: the top-level field and packages[""]. */
function lockVersions(lock) {
  const out = [["version", lock.version]];
  if (lock.packages && lock.packages[""]) out.push(['packages[""].version', lock.packages[""].version]);
  return out;
}

/**
 * Every version string that must agree, as [label, found, expected] rows.
 * Returns only the rows that disagree.
 * @param {string} root repo root holding components.json, cli/, gallery/, README.md
 */
export function checkVersionSync(root = DEFAULT_ROOT) {
  const dataVersion = readJson(join(root, "components.json")).meta.version;
  const cliPkg = readJson(join(root, "cli", "package.json"));
  const galleryPkg = readJson(join(root, "gallery", "package.json"));
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const badgeMatch = readme.match(/status-v([0-9.]+)-brightgreen/);

  const rows = [
    ["cli/package.json", cliPkg.version, dataVersion],
    ["gallery/package.json", galleryPkg.version, dataVersion],
    ["README.md status badge", badgeMatch ? badgeMatch[1] : null, dataVersion],
  ];

  for (const [dir, pkg] of [["cli", cliPkg], ["gallery", galleryPkg]]) {
    const lockPath = join(root, dir, "package-lock.json");
    if (!existsSync(lockPath)) continue;
    for (const [field, version] of lockVersions(readJson(lockPath))) {
      rows.push([`${dir}/package-lock.json ${field}`, version ?? null, pkg.version]);
    }
  }

  return { dataVersion, mismatches: rows.filter(([, found, expected]) => found !== expected) };
}

function main() {
  const root = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_ROOT;
  const { dataVersion, mismatches } = checkVersionSync(root);
  if (mismatches.length > 0) {
    console.error(
      `version drift (components.json meta.version is ${dataVersion}):\n` +
        mismatches
          .map(([label, found, expected]) => `  ${label.padEnd(40)} ${found ?? "(not found)"}  (want ${expected})`)
          .join("\n") +
        `\n\nSet them all to the same value before publishing; regenerate a lockfile with \`npm install --package-lock-only\`.`,
    );
    process.exit(1);
  }
  console.log(`version sync OK: ${dataVersion}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
