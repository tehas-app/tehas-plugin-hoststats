// bin/pack and scripts/pack.mjs: the release package (tehas-standard v3,
// plugin standard §3a), packed from this tree's dist/ and checked against
// the archive's rules, each refusal once.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import zlib from "node:zlib";
import { root } from "../sim/root.ts";
import { remove, sh } from "./tree.ts";

type Files = Map<string, Buffer>;
interface Pack {
  INDEX: string;
  contents(): { name: string; files: Files };
  indexOf(files: Files): string;
  tar(files: Files): Buffer;
  gzip(b: Buffer): Buffer;
  unpack(gz: Buffer): Files;
  problems(files: Files): string[];
}
const pack = (await import(path.join(root, "scripts/pack.mjs"))) as Pack;
const sha = (b: Buffer | string) => crypto.createHash("sha256").update(b).digest("hex");

/** A good package's files: the manifest, one dist/ file and the index. */
function good(): Files {
  const files: Files = new Map([
    ["tehas-plugin.json", Buffer.from("{}\n")],
    ["dist/driver/main.js", Buffer.from("export function run() {}\n")],
  ]);
  files.set(pack.INDEX, Buffer.from(pack.indexOf(files)));
  return files;
}
const refused = (gz: Buffer, why: RegExp) => assert.throws(() => pack.unpack(gz), { message: why });

test("the package holds the manifest, dist/ whole, the named skills and the index, and nothing else", () => {
  const { files } = pack.contents();
  const paths = [...files.keys()];
  assert.ok(paths.includes("tehas-plugin.json"));
  assert.ok(paths.includes(pack.INDEX));
  assert.ok(paths.includes("dist/driver/main.js"));
  assert.ok(
    paths.every((p) => p === "tehas-plugin.json" || p === pack.INDEX || p.startsWith("dist/") || p.startsWith("skills/")),
    paths.join(" "),
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "tehas-plugin.json"), "utf8")) as { skills?: string[] };
  for (const s of manifest.skills ?? []) assert.ok(paths.includes(s), s);
  assert.deepEqual(pack.problems(files), []);
});

test("the index is sha256sum's format, sorted by path, its own line left out", () => {
  const files = good();
  const want = `${sha("export function run() {}\n")}  dist/driver/main.js\n${sha("{}\n")}  tehas-plugin.json\n`;
  assert.equal(files.get(pack.INDEX)?.toString(), want);
});

test("packing is reproducible, and tar and sha256sum read the package as the index says", () => {
  const gz = pack.gzip(pack.tar(good()));
  assert.ok(gz.equals(pack.gzip(pack.tar(good()))));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plugin-pack-"));
  try {
    fs.writeFileSync(path.join(dir, "p.tgz"), gz);
    fs.mkdirSync(path.join(dir, "x"));
    execFileSync("tar", ["-xzf", "../p.tgz"], { cwd: path.join(dir, "x") });
    execFileSync("sha256sum", ["--check", "--quiet", pack.INDEX], { cwd: path.join(dir, "x") });
  } finally {
    remove(dir);
  }
});

test("a path longer than 100 bytes is split into ustar's prefix and read back whole", () => {
  const files: Files = new Map([
    ["tehas-plugin.json", Buffer.from("{}")],
    [`dist/${"d/".repeat(60)}main.js`, Buffer.from("x")],
  ]);
  files.set(pack.INDEX, Buffer.from(pack.indexOf(files)));
  assert.deepEqual([...pack.unpack(pack.gzip(pack.tar(files))).keys()].sort(), [...files.keys()].sort());
});

test("the archive's rules: a link, a .. path, a second gzip member, a bad header and two entries of one path are refused", () => {
  const plain = pack.tar(good());
  const withType = (t: string) => {
    const b = Buffer.from(plain);
    b.write(t, 156);
    let sum = 0;
    b.fill(0x20, 148, 156);
    for (let i = 0; i < 512; i++) sum += b[i] ?? 0;
    b.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
    return b;
  };
  refused(pack.gzip(withType("2")), /not a file or a directory \(type 2\)/);
  const gz = pack.gzip(plain);
  refused(Buffer.concat([gz, gz]), /more than one gzip member/);
  const bad = Buffer.from(plain);
  bad[0] = (bad[0] ?? 0) ^ 1;
  refused(pack.gzip(bad), /bad checksum/);
  const dotdot: Files = new Map([["../x", Buffer.from("x")]]);
  refused(pack.gzip(pack.tar(dotdot)), /has an empty, \. or \.\. segment/);
  const once = pack.tar(new Map([["dist/a.js", Buffer.from("a")]]));
  const twice = Buffer.concat([once.subarray(0, 1024), once]);
  refused(pack.gzip(twice), /in the archive twice/);
  refused(Buffer.from("not gzip at all, plainly"), /not gzip/);
});

test("an index that does not match, and a file a package does not hold, are problems", () => {
  const files = good();
  files.set("dist/driver/main.js", Buffer.from("changed"));
  assert.deepEqual(pack.problems(files), [`${pack.INDEX}: does not list exactly the package's files, sorted, with their sha256`]);
  const extra = good();
  extra.set("src/main.ts", Buffer.from("x"));
  assert.ok(pack.problems(extra).includes("src/main.ts: not a file a package holds"));
  const none = good();
  none.delete(pack.INDEX);
  assert.deepEqual(pack.problems(none), [`${pack.INDEX}: missing`]);
});

test("bin/pack packs build/release/<name>-<version>.plugin.tgz and checks it; --check refuses another tree's manifest", () => {
  const r = sh(root, "bin/pack", ["test"]);
  assert.equal(r.status, 0, r.out + r.err);
  const name = (JSON.parse(fs.readFileSync(path.join(root, "tehas-plugin.json"), "utf8")) as { name: string }).name;
  const file = path.join(root, "build/release", `${name}-test.plugin.tgz`);
  const digest = sha(pack.unpack(fs.readFileSync(file)).get(pack.INDEX) ?? "");
  assert.match(r.out, new RegExp(`digest sha256:${digest}`));
  assert.equal(sh(root, "bin/pack", ["--check", file]).status, 0);
  const other = good();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plugin-pack-"));
  try {
    fs.writeFileSync(path.join(dir, "o.tgz"), pack.gzip(pack.tar(other)));
    const c = sh(root, "bin/pack", ["--check", path.join(dir, "o.tgz")]);
    assert.equal(c.status, 1);
    assert.match(c.err, /pack: tehas-plugin.json: not this tree's/);
  } finally {
    remove(dir);
    fs.rmSync(file, { force: true });
  }
  assert.equal(sh(root, "bin/pack").status, 64);
  assert.equal(sh(root, "bin/pack", ["../x"]).status, 64);
});

test("the gzip header carries no name and time 0", () => {
  const gz = pack.gzip(pack.tar(good()));
  assert.equal(gz.readUInt32LE(4), 0);
  assert.equal((gz[3] ?? 0) & 8, 0);
  assert.ok(zlib.gunzipSync(gz).length % 10240 === 0);
});
