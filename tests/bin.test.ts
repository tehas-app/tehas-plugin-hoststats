// The author's utilities in bin/: reset removes only what it lists, its
// --dry-run changes nothing, and build makes dist/ from a clean tree with
// nothing of sim/ in it.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { root } from "../sim/root.ts";
import { copyTree, gitInit, linkTools, remove } from "./tree.ts";

const put = (dir: string, f: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
  fs.writeFileSync(path.join(dir, f), "x");
};
const has = (dir: string, f: string) => fs.existsSync(path.join(dir, f));
const reset = (dir: string, ...args: string[]) => execFileSync("bash", [path.join(dir, "bin", "reset"), ...args], { cwd: dir, encoding: "utf8" });

test("bin/reset --dry-run prints what it would remove and removes nothing", () => {
  const dir = copyTree();
  try {
    put(dir, "node_modules/a/index.js");
    put(dir, "test-results/out.txt");
    const out = reset(dir, "--dry-run");
    assert.match(out, /would remove dist\//);
    assert.match(out, /would remove node_modules\//);
    assert.match(out, /would remove test-results\//);
    for (const f of ["dist/driver/main.js", "node_modules/a/index.js", "test-results/out.txt"]) assert.ok(has(dir, f), f);
  } finally {
    remove(dir);
  }
});

test("bin/reset removes the listed paths and leaves the rest", () => {
  const dir = copyTree();
  try {
    put(dir, "node_modules/a/index.js");
    put(dir, "notes.local");
    const out = reset(dir);
    assert.match(out, /removed dist\//);
    assert.match(out, /removed node_modules\//);
    assert.doesNotMatch(out, /test-results/, "it names only what was there");
    assert.ok(!has(dir, "dist") && !has(dir, "node_modules"));
    for (const f of ["notes.local", "src/driver/main.ts", "sim/scenarios/ok.json", "package.json", "bin/reset"]) assert.ok(has(dir, f), f);
  } finally {
    remove(dir);
  }
});

test("bin/build makes dist/ from a clean tree, the same as this tree's dist/, with no sim/ in it", () => {
  const dir = copyTree((f) => f.startsWith("dist/"));
  try {
    linkTools(dir);
    assert.ok(!has(dir, "dist"));
    execFileSync("bash", [path.join(dir, "bin", "build")], { cwd: dir, encoding: "utf8" });
    // This tree's dist/ as it is on disk, committed or not: a new plugin's
    // first build is not committed yet.
    const here = fs.readdirSync(path.join(root, "dist"), { recursive: true, encoding: "utf8" }).filter((f) => fs.statSync(path.join(root, "dist", f)).isFile());
    assert.ok(here.length > 0);
    for (const f of here) assert.ok(fs.readFileSync(path.join(dir, "dist", f)).equals(fs.readFileSync(path.join(root, "dist", f))), f);
    const built = fs.readdirSync(path.join(dir, "dist"), { recursive: true, encoding: "utf8" });
    assert.ok(!built.some((f) => /(^|\/)sim(\/|$)|stub/.test(f)), "a file of sim/ in dist/");
    for (const f of built.filter((x) => x.endsWith(".js"))) {
      assert.doesNotMatch(fs.readFileSync(path.join(dir, "dist", f), "utf8"), /["'][^"']*\bsim\//, `${f} imports from sim/`);
    }
  } finally {
    remove(dir);
  }
});

// Code that reaches past the import rules, each form once.
const SNEAKY = `const m = "node" + ":fs";
export const a = import(m);
declare const require: (s: string) => unknown;
export const b = require("node:fs");
export const c = eval("1");
export const d = Function("return 1");
export const e = (globalThis as unknown as Record<string, unknown>)["process"];
`;

test("bin/build refuses a computed import, require, eval, Function and globalThis in the driver", () => {
  const dir = copyTree();
  try {
    linkTools(dir);
    fs.writeFileSync(path.join(dir, "src/driver/sneaky.ts"), SNEAKY);
    const r = spawnSync("bash", [path.join(dir, "bin", "build")], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    for (const what of [
      "a dynamic import of anything but a string literal",
      "require(",
      "eval",
      "Function( or new Function(",
      "globalThis: a driver looks nothing up by name",
    ]) {
      assert.ok(r.stderr.includes(`dist/driver/sneaky.js:`) && r.stderr.includes(`: ${what}`), `${what}\n${r.stderr}`);
    }
  } finally {
    remove(dir);
  }
});

test("bin/build names a crate with no rust-toolchain.toml, or no target in it, and exits 78", () => {
  for (const [file, want] of [
    [null, "has no rust-toolchain.toml; pin its channel and targets there"],
    ['[toolchain]\nchannel = "1.100.0"\n', "names no target; write targets"],
  ] as const) {
    const dir = copyTree();
    try {
      linkTools(dir);
      fs.mkdirSync(path.join(dir, "src/wasm/nt/src"), { recursive: true });
      fs.writeFileSync(path.join(dir, "src/wasm/nt/Cargo.toml"), '[package]\nname = "nt"\nversion = "0.1.0"\n');
      if (file) fs.writeFileSync(path.join(dir, "src/wasm/nt/rust-toolchain.toml"), file);
      const r = spawnSync("bash", [path.join(dir, "bin", "build")], { cwd: dir, encoding: "utf8" });
      assert.equal(r.status, 78, r.stdout + r.stderr);
      assert.ok(r.stderr.includes(want), r.stderr);
    } finally {
      remove(dir);
    }
  }
});

test("bin/build checks a driver module in a subfolder too", () => {
  const dir = copyTree();
  try {
    linkTools(dir);
    fs.mkdirSync(path.join(dir, "src/driver/util"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src/driver/util/bad.ts"), 'export const c = eval("1");\n');
    const r = spawnSync("bash", [path.join(dir, "bin", "build")], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stderr.includes("dist/driver/util/bad.js:1: eval"), r.stderr);
  } finally {
    remove(dir);
  }
});

test("bin/build checks every part of dist/ but vendor/ and wasm/: a shim, a run.module entry", () => {
  const dir = copyTree();
  try {
    linkTools(dir);
    const put = (f: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), text);
    };
    put("dist/shim/fs.js", 'import fs from "node:fs";\nexport const read = fs.readFileSync;\n');
    put("dist/child/scan.js", 'import { read } from "../shim/fs.js";\nexport const main = () => eval("read");\n');
    put("dist/child/up.js", 'import { x } from "../view/host.js";\nexport const y = x;\n');
    put("dist/child/old.mjs", "export const z = 1;\n");
    put("dist/child/package.json", '{"type":"commonjs"}\n');
    put("dist/child/long.js", `export const s = "${"a".repeat(1001)}";\n`);
    put("dist/vendor/lib/upstream.js", 'export const f = new Function("return 1");\n');
    put("dist/child/vendored.js", 'import { f } from "../vendor/lib/upstream.js";\nexport const g = f;\n');
    const r = spawnSync("bash", [path.join(dir, "bin", "build")], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    for (const want of [
      "dist/shim/fs.js: imports node:fs",
      "dist/child/scan.js:2: eval",
      "dist/child/up.js: imports ../view/host.js",
      "dist/child/old.mjs: not a file this part may hold",
      "dist/child/package.json: not a file this part may hold",
      "dist/child/long.js:1: a line over 1,000 characters",
    ])
      assert.ok(r.stderr.includes(want), `${want}\n${r.stderr}`);
    assert.ok(!r.stderr.includes("dist/child/scan.js: imports"), "an import inside dist/ is allowed");
    assert.ok(!r.stderr.includes("dist/child/vendored.js"), "a run part may import its verified dist/vendor/ library");
    assert.ok(!r.stderr.includes("dist/vendor/lib/"), "verified vendor bytes are not read as own code");
  } finally {
    remove(dir);
  }
});

test("bin/build reads imports from the syntax tree and refuses what hides around the parts", () => {
  const dir = copyTree();
  try {
    linkTools(dir);
    const put = (f: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.writeFileSync(path.join(dir, f), text);
    };
    const outside = fs.mkdtempSync(path.join(path.dirname(dir), "outside-"));
    fs.writeFileSync(path.join(outside, "x.js"), 'import fs from "node:fs";\n');
    put("dist/loose.js", 'import fs from "node:fs";\n');
    fs.symlinkSync(outside, path.join(dir, "dist/linked"));
    put("dist/tools/a.js", 'const a = 1; import fs from "node:fs";\nexport { a, fs };\n');
    put("dist/tools/b.js", '/* c */ import p from "node:path";\nexport { p };\n');
    put("dist/tools/c.js", 'export const c = () => import ("node:fs");\n');
    put("dist/tools/d.js", 'import { x } from "./%2e%2e/%2e%2e/view/host.js";\nexport { x };\n');
    put("dist/tools/e.js.map", "{}\n");
    const r = spawnSync("bash", [path.join(dir, "bin", "build")], { cwd: dir, encoding: "utf8" });
    fs.rmSync(outside, { recursive: true, force: true });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    for (const want of [
      "dist/loose.js: a file at the top of dist/",
      "dist/linked: a link",
      "dist/tools/a.js: imports node:fs",
      "dist/tools/b.js: imports node:path",
      "dist/tools/c.js: imports node:fs",
      "dist/tools/d.js: imports ./%2e%2e/%2e%2e/view/host.js",
      "dist/tools/e.js.map: not a file this part may hold",
    ])
      assert.ok(r.stderr.includes(want), `${want}\n${r.stderr}`);
  } finally {
    remove(dir);
  }
});

test("the architecture test refuses the same forms in src/, and global state", () => {
  const dir = copyTree();
  try {
    fs.writeFileSync(path.join(dir, "src/driver/sneaky.ts"), `${SNEAKY}export let f = 1;\n`);
    gitInit(dir);
    const r = spawnSync("python3", ["-I", "scripts/architecture.py"], { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    for (const id of ["computed-import", "no-eval", "driver-global-lookup", "global-state"]) {
      assert.match(r.stdout + r.stderr, new RegExp(`${id} \\(R\\d+\\): \\d+ places, 0 allowed`), id);
    }
  } finally {
    remove(dir);
  }
});
