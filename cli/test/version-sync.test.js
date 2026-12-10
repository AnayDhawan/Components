import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

import { checkVersionSync } from "../scripts/check-version-sync.js";

const dirs = [];
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

/** A minimal repo root with every versioned file at `v`, then `overrides` applied. */
function fixture(v, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "components-skill-version-sync-"));
  dirs.push(root);
  const lock = (name, version) => ({ name, version, lockfileVersion: 3, packages: { "": { name, version } } });
  const files = {
    "components.json": { meta: { version: v } },
    "cli/package.json": { name: "components-skill", version: v },
    "gallery/package.json": { name: "components-gallery", version: v },
    "cli/package-lock.json": lock("components-skill", v),
    "gallery/package-lock.json": lock("components-gallery", v),
    ...overrides,
  };
  mkdirSync(join(root, "cli"));
  mkdirSync(join(root, "gallery"));
  for (const [path, body] of Object.entries(files)) writeFileSync(join(root, path), JSON.stringify(body));
  writeFileSync(join(root, "README.md"), `![status](https://img.shields.io/badge/status-v${v}-brightgreen)\n`);
  return root;
}

describe("check-version-sync", () => {
  it("passes when every version agrees", () => {
    assert.deepEqual(checkVersionSync(fixture("2.0.0")).mismatches, []);
  });

  it("fails when cli/package-lock.json root version is stale", () => {
    const lock = { name: "components-skill", version: "1.9.0", lockfileVersion: 3, packages: { "": { version: "1.9.0" } } };
    const labels = checkVersionSync(fixture("2.0.0", { "cli/package-lock.json": lock })).mismatches.map((m) => m[0]);
    assert.deepEqual(labels, ["cli/package-lock.json version", 'cli/package-lock.json packages[""].version']);
  });

  it("fails when only gallery/package-lock.json packages[\"\"] is stale", () => {
    const lock = { name: "components-gallery", version: "2.0.0", lockfileVersion: 3, packages: { "": { version: "1.9.0" } } };
    const { mismatches } = checkVersionSync(fixture("2.0.0", { "gallery/package-lock.json": lock }));
    assert.equal(mismatches.length, 1);
    assert.deepEqual(mismatches[0], ['gallery/package-lock.json packages[""].version', "1.9.0", "2.0.0"]);
  });
});
