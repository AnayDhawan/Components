import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";

import { fetchItem, installList, localPath, resolveRef } from "../src/commands/fetch.js";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "components-skill-fetch-test-"));
  dirs.push(d);
  return d;
}
after(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const REGISTRY = {
  showpiece: [
    {
      name: "blur-text",
      ref: "npx shadcn@latest add \"https://reactbits.dev/r/BlurText-TS-TW\"",
      fetch: { method: "registry_cli", cli: "shadcn", url: "https://reactbits.dev/r/BlurText-TS-TW" },
      frameworks: {
        svelte: {
          library: "svelte-bits",
          ref: "fetch registry item ...",
          fetch: { method: "registry_item", url: "https://sveltebits.xyz/r/blur-text.json" },
        },
      },
    },
  ],
};

const ITEM = {
  name: "blur-text",
  dependencies: ["motion", "motion@^12.38.0"],
  files: [{ target: "$lib/components/svelte-bits/BlurText.svelte", content: "<p>blur</p>\n" }],
};

const fakeFetch = (body, status = 200) => async () => ({ ok: status < 400, status, json: async () => body });

describe("fetch: placement", () => {
  it("writes $lib/ targets under src/lib/, exactly where smoke-test.mjs puts them", async () => {
    const cwd = tmp();
    const plan = await fetchItem("blur-text", { cwd, registry: REGISTRY, fetchImpl: fakeFetch(ITEM) });
    const placed = join(cwd, "src", "lib", "components", "svelte-bits", "BlurText.svelte");
    assert.deepEqual(plan.written, ["src/lib/components/svelte-bits/BlurText.svelte"]);
    assert.equal(readFileSync(placed, "utf8"), "<p>blur</p>\n");
    assert.deepEqual(installList(plan.dependencies), ["motion@^12.38.0"]);
  });

  it("--dry-run lists the plan and writes nothing", async () => {
    const cwd = tmp();
    const plan = await fetchItem("blur-text", { cwd, dryRun: true, registry: REGISTRY, fetchImpl: fakeFetch(ITEM) });
    assert.equal(plan.files[0].path, "src/lib/components/svelte-bits/BlurText.svelte");
    assert.deepEqual(plan.written, []);
    assert.ok(!existsSync(join(cwd, "src")));
  });

  it("refuses to overwrite an existing file without --force", async () => {
    const cwd = tmp();
    const dir = join(cwd, "src", "lib", "components", "svelte-bits");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "BlurText.svelte"), "mine\n");
    const plan = await fetchItem("blur-text", { cwd, registry: REGISTRY, fetchImpl: fakeFetch(ITEM) });
    assert.deepEqual(plan.refused, ["src/lib/components/svelte-bits/BlurText.svelte"]);
    assert.equal(readFileSync(join(dir, "BlurText.svelte"), "utf8"), "mine\n");
    await fetchItem("blur-text", { cwd, force: true, registry: REGISTRY, fetchImpl: fakeFetch(ITEM) });
    assert.equal(readFileSync(join(dir, "BlurText.svelte"), "utf8"), "<p>blur</p>\n");
  });
});

describe("fetch: refusals", () => {
  it("never writes outside src/lib/", () => {
    assert.throws(() => localPath("$lib/../../etc/passwd"), /does not stay inside src\/lib/);
    assert.throws(() => localPath("src/lib/x.svelte"), /not \$lib\/-rooted/);
    assert.equal(localPath("$lib/a/B.svelte"), "src/lib/a/B.svelte");
  });

  it("points a registry_cli ref back at its command", () => {
    assert.throws(() => resolveRef(REGISTRY, "blur-text", "react"), /Run its ref instead/);
  });

  it("names the variants an entry has", () => {
    assert.throws(() => resolveRef(REGISTRY, "blur-text", "vue"), /has no vue variant \(it has: react, svelte\)/);
  });

  it("reports an HTTP failure", async () => {
    await assert.rejects(fetchItem("blur-text", { cwd: tmp(), registry: REGISTRY, fetchImpl: fakeFetch({}, 404) }), /HTTP 404/);
  });
});
