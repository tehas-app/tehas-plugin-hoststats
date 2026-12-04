// Packs and checks the release package (tehas-standard v3, plugin standard
// §3a), as bin/pack's Node half. Runs on the author's machine or in CI,
// never in the plugin or the operator.
//
//   node scripts/pack.mjs <version>        packs build/release/<name>-<version>.plugin.tgz
//   node scripts/pack.mjs --check <file>   checks a package, and that its
//                                          manifest and skills are this tree's
//
// The package holds tehas-plugin.json, dist/ whole, the skill files the
// manifest names, and the index tehas-package.sha256: one line per other
// file, `<sha256>  <path>`, sorted by path as bytes. The package digest is
// the index's sha256; it is what a vetted entry names, so it does not
// depend on the archive's bytes. The archive is written reproducibly
// anyway: a ustar tar, entries sorted, times, owners and groups 0, modes
// 0644, gzipped with no name and time 0.
//
// Each line it prints is `pack: ...`; a refusal is `pack: <path>: <problem>`
// and exit 1.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
export const INDEX = "tehas-package.sha256";
const MANIFEST = "tehas-plugin.json";
/** The caps a host sets (plugin standard §12); these are the template's own. */
const MOST_ENTRIES = 5000;
const MOST_UNPACKED = 64 * 1024 * 1024;

const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

/** Every file under `dir`, as paths relative to the root, refusing links. */
function filesUnder(dir) {
  const out = [];
  const walk = (rel) => {
    for (const name of fs.readdirSync(path.join(root, rel))) {
      const r = `${rel}/${name}`;
      const st = fs.lstatSync(path.join(root, r));
      if (st.isSymbolicLink()) throw new Error(`${r}: a link; a package holds files only`);
      if (st.isDirectory()) walk(r);
      else if (st.isFile()) out.push(r);
      else throw new Error(`${r}: not a file`);
    }
  };
  walk(dir);
  return out;
}

/** What goes in: path to bytes, the index included. */
export function contents() {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, MANIFEST), "utf8"));
  if (!fs.existsSync(path.join(root, "dist"))) throw new Error("dist/: missing; run bin/build first");
  const paths = [MANIFEST, ...filesUnder("dist"), ...(manifest.skills ?? [])];
  for (const p of manifest.skills ?? [])
    if (typeof p !== "string" || !p.startsWith("skills/")) throw new Error(`${MANIFEST}: skills: ${p} is not under skills/`);
  const files = new Map();
  for (const p of [...new Set(paths)].sort(byBytes)) files.set(p, fs.readFileSync(path.join(root, p)));
  files.set(INDEX, Buffer.from(indexOf(files)));
  return { name: manifest.name, files };
}

/** The index of `files` (the index itself left out). */
export function indexOf(files) {
  return [...files.keys()]
    .filter((p) => p !== INDEX)
    .sort(byBytes)
    .map((p) => `${sha256(files.get(p))}  ${p}\n`)
    .join("");
}

/** One ustar header field: `s` as bytes, zero padded. */
function field(h, at, len, s) {
  const b = Buffer.from(s);
  if (b.length > len) throw new Error(`a header field is longer than ${len} bytes: ${s}`);
  b.copy(h, at);
}
const octal = (n, len) => `${n.toString(8).padStart(len - 1, "0")}\0`;

/** A path as ustar's name and prefix, split at a `/`. */
function nameAndPrefix(p) {
  if (Buffer.byteLength(p) <= 100) return ["", p];
  for (let i = p.lastIndexOf("/"); i > 0; i = p.lastIndexOf("/", i - 1)) {
    const [prefix, name] = [p.slice(0, i), p.slice(i + 1)];
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) return [prefix, name];
  }
  throw new Error(`${p}: too long for a ustar path; shorten it`);
}

/** The files as a reproducible ustar archive. */
export function tar(files) {
  const blocks = [];
  for (const p of [...files.keys()].sort(byBytes)) {
    const body = files.get(p);
    const h = Buffer.alloc(512);
    const [prefix, name] = nameAndPrefix(p);
    field(h, 0, 100, name);
    field(h, 100, 8, octal(0o644, 8));
    field(h, 108, 8, octal(0, 8));
    field(h, 116, 8, octal(0, 8));
    field(h, 124, 12, octal(body.length, 12));
    field(h, 136, 12, octal(0, 12));
    h.fill(0x20, 148, 156);
    field(h, 156, 1, "0");
    field(h, 257, 6, "ustar\0");
    field(h, 263, 2, "00");
    field(h, 345, 155, prefix);
    let sum = 0;
    for (const b of h) sum += b;
    field(h, 148, 8, `${sum.toString(8).padStart(6, "0")}\0 `);
    blocks.push(h, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  const all = Buffer.concat(blocks);
  // A whole 10 KiB record, as tar writes one.
  return Buffer.concat([all, Buffer.alloc((10240 - (all.length % 10240)) % 10240)]);
}

/** A gzip of `b` with no name and time 0. */
export const gzip = (b) => zlib.gzipSync(b, { level: 9 });

const str = (h, at, len) => {
  const end = h.indexOf(0, at);
  return h.subarray(at, end < 0 || end > at + len ? at + len : end).toString("utf8");
};
const num = (h, at, len) => Number.parseInt(str(h, at, len).trim() || "0", 8);

/** The one gzip member's bytes, or throws: a second member is refused. */
function gunzipOne(gz) {
  if (gz.length < 18 || gz[0] !== 0x1f || gz[1] !== 0x8b || gz[2] !== 8) throw new Error("not gzip");
  const flags = gz[3];
  let at = 10;
  if (flags & 4) at += 2 + gz.readUInt16LE(at);
  for (const bit of [8, 16])
    if (flags & bit) {
      while (gz[at] !== 0) at++;
      at++;
    }
  if (flags & 2) at += 2;
  const { buffer, engine } = zlib.inflateRawSync(gz.subarray(at), { info: true, maxOutputLength: MOST_UNPACKED + 1024 * 1024 });
  const end = at + engine.bytesWritten + 8;
  if (end !== gz.length) throw new Error("more than one gzip member, or bytes after it");
  if (gz.readUInt32LE(end - 8) !== zlib.crc32(buffer)) throw new Error("its gzip checksum does not match");
  return buffer;
}

/** A path the archive may hold. */
function pathProblem(p) {
  if (p === "" || p.startsWith("/") || p.includes("\\")) return "not a relative path with /";
  if (p.split("/").some((s) => s === "" || s === "." || s === "..")) return "has an empty, . or .. segment";
  if (Buffer.from(p, "utf8").toString("utf8") !== p) return "not UTF-8";
  return null;
}

/** The files of a package, or throws with the first problem (plugin standard §3a). */
export function unpack(gz) {
  const t = gunzipOne(gz);
  const files = new Map();
  let entries = 0;
  let unpacked = 0;
  let paxPath = null;
  for (let at = 0; at + 512 <= t.length; ) {
    const h = t.subarray(at, at + 512);
    if (h.every((b) => b === 0)) break;
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 0x20 : h[i];
    if (sum !== num(h, 148, 8)) throw new Error(`a header at ${at} has a bad checksum`);
    const type = String.fromCharCode(h[156] || 0x30);
    const size = num(h, 124, 12);
    const body = t.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") {
      const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"));
      paxPath = m ? m[1] : null;
      continue;
    }
    const prefix = str(h, 345, 155);
    const p = (paxPath ?? (prefix ? `${prefix}/${str(h, 0, 100)}` : str(h, 0, 100))).replace(/\/$/, "");
    paxPath = null;
    if (++entries > MOST_ENTRIES) throw new Error(`more than ${MOST_ENTRIES} entries`);
    const bad = pathProblem(p);
    if (bad) throw new Error(`${p}: ${bad}`);
    if (type === "5") continue;
    if (type !== "0") throw new Error(`${p}: not a file or a directory (type ${type})`);
    if (files.has(p)) throw new Error(`${p}: in the archive twice`);
    unpacked += size;
    if (unpacked > MOST_UNPACKED) throw new Error(`over ${MOST_UNPACKED} bytes unpacked`);
    files.set(p, Buffer.from(body));
  }
  return files;
}

/** The problems of a package's files against its index and layout; none when it is good. */
export function problems(files) {
  const out = [];
  const index = files.get(INDEX);
  if (!index) return [`${INDEX}: missing`];
  if (!files.has(MANIFEST)) out.push(`${MANIFEST}: missing`);
  for (const p of files.keys())
    if (p !== INDEX && p !== MANIFEST && !p.startsWith("dist/") && !p.startsWith("skills/")) out.push(`${p}: not a file a package holds`);
  if (index.toString("utf8") !== indexOf(files)) out.push(`${INDEX}: does not list exactly the package's files, sorted, with their sha256`);
  return out;
}

function main(args) {
  if (args[0] === "--check" && args.length === 2) {
    const files = unpack(fs.readFileSync(args[1]));
    const bad = problems(files);
    // The manifest and the skills must be this tree's, byte for byte.
    for (const p of files.keys())
      if ((p === MANIFEST || p.startsWith("skills/")) && !(fs.existsSync(path.join(root, p)) && fs.readFileSync(path.join(root, p)).equals(files.get(p))))
        bad.push(`${p}: not this tree's`);
    if (bad.length) throw new Error(bad[0]);
    console.log(`pack: ${args[1]}: good, digest sha256:${sha256(files.get(INDEX))}`);
    return;
  }
  if (args.length !== 1 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(args[0])) throw new Error("usage: bin/pack <version> | bin/pack --check <file>");
  const { name, files } = contents();
  const out = path.join(root, "build/release", `${name}-${args[0]}.plugin.tgz`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const gz = gzip(tar(files));
  const bad = problems(unpack(gz));
  if (bad.length) throw new Error(bad[0]);
  fs.writeFileSync(out, gz);
  console.log(`pack: ${path.relative(root, out)}: ${files.size} files, digest sha256:${sha256(files.get(INDEX))}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`pack: ${e.message}`);
    process.exit(e.message.startsWith("usage:") ? 64 : 1);
  }
}
