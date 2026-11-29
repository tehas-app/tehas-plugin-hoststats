// Makes dist/ from src/, as bin/build's Node half. Runs on the author's
// machine or in CI, never in the plugin.
//
// - src/driver/*.ts: TypeScript 7's tsc checks the types and writes readable
//   ES2023 to dist/driver/.
// - src/view/*.ts and *.tsx: tsc checks the types and writes build/view/,
//   keeping the JSX (tsc has no Solid transform). Solid 2's compiler, through
//   Babel (@solidjs/babel-plugin, DOM mode, ESM), turns each .jsx there into
//   dist/view/*.js.
// - src/view/*.html and *.css: copied as is.
//
// A type error stops the build (noEmitOnError).
//
// Then it checks dist/ the way spec v2 part 3 vets it, as far as a builder
// can: no minified lines, no eval, no source maps, and imports only from the
// allowed places, and nothing from sim/ or tests/. TODO(#3301): `tehas
// plugin check` replaces this check.
//
// Nothing is minified or bundled, so dist/ reads like src/. The spec has one
// allowance, for floorplan alone (floating spec part 5, its "floorplan"
// block): its builder aliases upstream's node:* imports to its own shim, with
// upstream's verified bytes otherwise unchanged. No other plugin bundles.
//
// Every part of dist/ is checked, not only driver/ and view/: a module a
// run.module call runs, or a shim, is code the operator runs. Only
// dist/vendor/ (verified bytes, checked against upstream) and dist/wasm/
// are left out.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseSync, transformSync } from "@babel/core";

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(root, "src");
const dist = path.join(root, "dist");

const build = path.join(root, "build");
for (const d of [path.join(dist, "driver"), path.join(dist, "view"), build]) fs.rmSync(d, { recursive: true, force: true });

const tsc = path.join(root, "node_modules", ".bin", "tsc");
for (const config of ["tsconfig.driver.json", "tsconfig.view.json"]) {
  try {
    execFileSync(tsc, ["-p", path.join(root, config)], { stdio: "inherit" });
  } catch {
    console.error(`build: tsc -p ${config} failed`);
    process.exit(1);
  }
}

const viewOut = path.join(dist, "view");
fs.mkdirSync(viewOut, { recursive: true });
for (const name of fs.readdirSync(path.join(src, "view")).sort()) {
  if (name.endsWith(".html") || name.endsWith(".css")) fs.copyFileSync(path.join(src, "view", name), path.join(viewOut, name));
}
for (const name of fs.readdirSync(path.join(build, "view")).sort()) {
  const from = path.join(build, "view", name);
  if (name.endsWith(".jsx")) {
    const out = transformSync(fs.readFileSync(from, "utf8"), {
      filename: from,
      babelrc: false,
      configFile: false,
      compact: false,
      retainLines: false,
      plugins: [["@solidjs/babel-plugin", { generate: "dom" }]],
    });
    if (!out?.code) throw new Error(`${name}: the compiler gave no output`);
    fs.writeFileSync(path.join(viewOut, name.replace(/\.jsx$/, ".js")), `${out.code}\n`);
  } else if (name.endsWith(".js")) {
    fs.copyFileSync(from, path.join(viewOut, name));
  }
}

// The checks. Each rule is spec v2 part 3's; the limit is its 1,000.
const problems = [];
// Code that can reach what the import rules forbid, refused wherever it is,
// comments included: nothing is let through for being hard to read.
const REFUSED = [
  { pattern: /\brequire\s*\(/, what: "require(", where: ["run", "view"] },
  { pattern: /\beval\b/, what: "eval", where: ["run", "view"] },
  { pattern: /\bFunction\s*\(/, what: "Function( or new Function(", where: ["run", "view"] },
  { pattern: /\bglobalThis\b/, what: "globalThis: a driver looks nothing up by name", where: ["run"] },
];
// Where an import may land. A module the operator runs (driver/, and any
// other part such as a run.module entry or a shim) imports tehas, its own
// dist/ files outside view/ and wasm/, or its verified dist/vendor/
// libraries. A view imports the kit's Solid, its own dist/view/ files or its
// verified dist/vendor/ libraries. A relative specifier is plain path
// characters only (no %, \, : or spaces), resolved and then checked.
const SAFE_SPEC = /^\.{1,2}\/[A-Za-z0-9_./-]*$/;
const landsIn = (file, spec, roots) => {
  if (!SAFE_SPEC.test(spec)) return false;
  const to = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
  return roots.some((r) => to.startsWith(r));
};
const allowed = {
  run: (file, spec) => spec === "tehas" || (landsIn(file, spec, ["dist/", "dist/vendor/"]) && !landsIn(file, spec, ["dist/view/", "dist/wasm/"])),
  view: (file, spec) => spec === "solid-js" || spec === "@solidjs/web" || landsIn(file, spec, ["dist/view/", "dist/vendor/"]),
};
// The files a part may hold (spec part 3, H5: only known files). Anything
// else is refused, so no check is blind to a file the host would load.
const KNOWN = {
  run: /\.js$/,
  view: /\.(js|html|css|json|svg|png|jpg|webp|gif)$|^wasm\/[A-Za-z0-9_-]+\.wasm$/,
};
const UNCHECKED = new Set(["vendor", "wasm"]);

/** Every import specifier of a module, read from its syntax tree, and whether a dynamic one is not a plain string. */
function importsOf(file, text) {
  let ast;
  try {
    ast = parseSync(text, { filename: file, sourceType: "module", babelrc: false, configFile: false });
  } catch (e) {
    problems.push(`${file}: does not parse as an ES module: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
    return [];
  }
  const specs = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n);
      return;
    }
    if (["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(node.type) && node.source) specs.push(node.source.value);
    const dynamic =
      node.type === "ImportExpression" ? node.source : node.type === "CallExpression" && node.callee?.type === "Import" ? node.arguments?.[0] : undefined;
    if (dynamic !== undefined) {
      if (dynamic?.type === "StringLiteral") specs.push(dynamic.value);
      else if (dynamic?.type === "TemplateLiteral" && dynamic.expressions.length === 0) specs.push(dynamic.quasis[0]?.value.cooked ?? "");
      else problems.push(`${file}:${node.loc?.start.line ?? 0}: a dynamic import of anything but a string literal`);
    }
    for (const [k, v] of Object.entries(node)) if (k !== "loc" && k !== "start" && k !== "end") visit(v);
  };
  visit(ast.program);
  return specs;
}

/**
 * Every file under `dir` at any depth, as paths relative to it. A link is
 * never followed: it is a problem. The same discipline as the platform's
 * console/attach/src/plugin_files.rs and scripts/validate.ts's walk.
 */
function walk(dir, rel = "") {
  const out = [];
  for (const name of fs.readdirSync(path.join(dir, rel)).sort()) {
    const r = rel ? `${rel}/${name}` : name;
    const st = fs.lstatSync(path.join(dir, r));
    if (st.isSymbolicLink()) problems.push(`${path.relative(root, path.join(dir, r))}: a link; make it a plain file`);
    else if (st.isDirectory()) out.push(...walk(dir, r));
    else out.push(r);
  }
  return out;
}
// dist/ holds parts, each a folder. A file or a link at its top is refused.
const parts = [];
for (const name of fs.existsSync(dist) ? fs.readdirSync(dist).sort() : []) {
  const st = fs.lstatSync(path.join(dist, name));
  if (st.isSymbolicLink()) problems.push(`dist/${name}: a link; make it a plain folder`);
  else if (!st.isDirectory()) problems.push(`dist/${name}: a file at the top of dist/; put it in a part's folder`);
  else if (!UNCHECKED.has(name)) parts.push(name);
}
for (const top of parts) {
  const part = top === "view" ? "view" : "run";
  for (const name of walk(path.join(dist, top))) {
    const file = `dist/${top}/${name}`;
    if (!KNOWN[part].test(name)) {
      problems.push(
        `${file}: not a file this part may hold (${part === "view" ? "a view holds .js, .html, .css, .json and images" : "a run part holds .js ES modules"}); build it to one, or put verified bytes in dist/vendor/`,
      );
      continue;
    }
    if (!name.endsWith(".js")) continue;
    const text = fs.readFileSync(path.join(dist, top, name), "utf8");
    text.split("\n").forEach((l, i) => {
      if (l.length > 1000) problems.push(`${file}:${i + 1}: a line over 1,000 characters`);
      for (const r of REFUSED) if (r.where.includes(part) && r.pattern.test(l)) problems.push(`${file}:${i + 1}: ${r.what}`);
    });
    if (/sourceMappingURL/.test(text)) problems.push(`${file}: a source map`);
    if (/["'][^"']*\b(sim|tests)\//.test(text)) problems.push(`${file}: names sim/ or tests/, which are development only`);
    for (const spec of importsOf(file, text)) if (!allowed[part](file, spec)) problems.push(`${file}: imports ${spec}`);
  }
}
if (problems.length) {
  for (const p of problems) console.error(`build: ${p}`);
  process.exit(1);
}
console.log("build: dist/ made from src/ and checked");
