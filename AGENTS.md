# AGENTS.md

This repository follows tehas-standard std4 (`.tehas/tehas.toml`): https://github.com/tehas-app/tehas-standard/tree/std4/std4

<!-- opening -->
This repository is the tehas plugin `hoststats`. It started from the example plugin (tehas-app/tehas-plugin-example); its parts are this plugin's own now.
<!-- /opening -->

The plugin follows plugin spec v2, revision 11 (the operator). `README.md` has the map
and the commands; the template's `skills/make-a-plugin/SKILL.md`
(tehas-app/tehas-plugin-example) has the whole path.

## What a plugin is

A plugin is files. `src/` is the source people read; `dist/` is what tehas
vets and runs, made by `bin/build` and never committed: the release
workflow builds it once from the tagged commit and ships it in the release
package (plugin standard §3a). tehas never
builds a plugin. A plugin may hold many parts (views, timed runs, skills, a
WebAssembly module). They share the stub in `sim/stub/` and one test set.
To add a part, copy the nearest one; to remove one, delete its files, its
manifest entry, its grant and its tests.

## Architecture

The rules of tehas-standard std4 in short, then the departures this
repository takes. `docs/architecture.md` has the knowledge map, the ports,
the departures with their reasons and the grades; `docs/adr/` the
decisions; `docs/architecture-review.md` the questions each pull request
answers.

### The rules

- **R1 to R10**, the architecture method: one owner for each piece of
  knowledge; outside systems behind ports; a pure core with effects at the
  edge; typed seams; deep modules; failures in the adapter; tests at the
  interface; dependencies inward; expand then contract; small steps.
- **R11, the kit.** A view is static HTML, or one custom element drawn
  with the kit's Solid (HTML and JS, or JSX), and nothing else but libraries
  verified in `dist/vendor/`. Each view kind is `<name>.ts`, a pure
  `<name>.model.ts` and the one drawing file `<name>.render.tsx`.
- **R12, typed sources.** TypeScript 7 in `src/`, strict, checked against
  `tehas.d.ts`. No escape hatches (`@ts-ignore`, `@ts-nocheck`, `any`,
  `{*}`).
  `dist/` is readable: not minified, no `eval`, no `new Function`, no
  source maps, no line over 1,000 characters, in every part but the
  verified `dist/vendor/`. Nothing is bundled; the spec's one allowance is
  floorplan's builder aliasing `node:*` to its shim (floating spec part 5,
  the floorplan block).
- **R13, pure models.** The view models and the driver's core read no DOM,
  network, clock or storage; every host call is made in `main.ts`, the one
  shell module `run(raw)` drives; `run` takes the
  context as JSON text and returns the answer as JSON text.
- **R14, the host's surfaces.** Files, state and the model only through the
  `tehas` module; heavy compute in the plugin's own WebAssembly module.
- **R15, the prototype is the oracle.** `prototype/index.html` draws the
  view with sample data; `prototype/oracle/scenarios.js` names each
  behaviour. A change to what the view shows changes the prototype and its
  scenario first, and the oracle runs every scenario on the prototype and
  on the built view.
- **A driver imports only `tehas`** and its own files. Never `node:`, never a
  package. Packages are fine in `bin/`, `scripts/`, `sim/`, `tests/` and the
  build.
- **Grants.** Each entry in `asks` is used by a part, and each host call is
  covered by a grant. Ask for the least. Writing to `/out` needs no grant.
- **No network, no secrets.** A driver reaches only the `tehas` module; a
  view reaches nothing but its port (`connect-src 'none'`). No tokens in code, logs or tests. Stub data is
  random and marked `test-`.
- **Fail closed.** A missing or malformed setting stops with a clear
  message and an exit status, never a default.
- **Tests first.** Every behaviour change comes with a test, written first,
  at the interface, on the stub. A test that moves to `tehas plugin test`
  says `TODO(#3297)`.
- **Style.** TypeScript strict and formatted; bash with `set -euo pipefail`,
  a header comment (what, usage, exit statuses) and shellcheck clean; prose
  plain, in short sentences, with no em dashes; comments terse, saying why.
- **Do not edit your own gates** in a work cycle: `AGENTS.md`,
  `.github/`, `.tehas/`, `scripts/architecture.py`,
  `scripts/architecture_test.py`, `prototype/oracle/kit/`,
  `scripts/validate.ts` and `biome.json`. Say in the pull request when one
  is wrong. The files `.tehas/tehas.toml` pins are tehas-standard's, the
  same in every tehas repository, and are taken again only with
  `tools/dot_tehas.py sync`.

### The departures

Each is written in full, with its reason, in `docs/architecture.md`
section 8.

- **D1, R1.** The output file `/out/host.json` (the view reads it by its
  bare name `host.json`), the action `refresh` and the refresh answer's
  shape are written in the driver's core and the view's model, which are
  built apart. `tests/agreement.test.ts` fails when
  the two disagree.
- **D2, R11 and R15.** The view's own element, port module and tokens,
  and a prototype without the kit, until tehas offers its kit to plugin
  views (tehas-factory#3305).
- **D3, R12.** `src/tehas.d.ts` and the run's `Ctx` are stand-ins for the
  host's generated types (tehas-factory#3297).
- **D4, R13.** The tests run in Node on the stub, not in the engine
  (tehas-factory#3297).
- **D5, R14.** The manifest is checked against a copy of the host's
  schema, and `tehas plugin check` is a placeholder (tehas-factory#3301,
  #3297).
- **D6, A5.** No end-to-end run against a real host before a tag.
- **D7, R12.** The shell and tooling escape counts are filed under R4,
  since in a plugin R12's checks read `src/` only.
- **D9.** Only the `architecture` job installs nothing; it fetches only the
  standard's latest std4 stamp. The others
  install their pinned tools from the npm registry by lockfile, and
  `check` also installs the Chromium build its locked Playwright names.

## What enforces each rule

| Rule | Checked by |
| --- | --- |
| R1: the feed path, the output file and the action's name only in their owners; the driver and the view agree on the names and the answer's shape (D1) | `scripts/architecture.py` (`feed-path`, `out-path`, `refresh-action`); `tests/agreement.test.ts` |
| R2, R3, R4, R8: driver imports; no computed `import(`, `require(`, `eval` or `Function(`; no `globalThis` or network in a driver; no `any`; no global state | `scripts/architecture.py` (`.tehas/architecture.toml`); `bin/build` for `dist/` |
| R5: public items per module | `scripts/architecture.py` (`public-items`, reported) |
| R11: no `fetch` in the views, no raw HTML, Solid only in views, no copy of Solid or the kit, nothing vendored unlisted | `scripts/architecture.py` (`kit-*`, `vendor-unlisted`); `bin/build` (view imports) |
| R12: tsc strict; shellcheck; no `@ts-ignore`, `@ts-nocheck`, `any`, `{*}`, `# type: ignore`, `shellcheck disable` | `bin/build`, `bin/validate` (types), check.yml `types` (tsc and shellcheck), `scripts/validate.ts` (the strict family never off in the tsconfig files), `scripts/architecture.py` (`ts-strict`, `ts-escape`, `py-escape`, `tools-ts-escape`, `sh-escape`) |
| R13: the models and the driver's core are pure | `scripts/architecture.py` (`model-pure`) |
| R14: no provider host or key; `dist/` never tracked, shipped in the release package (plugin standard §3a) | `scripts/architecture.py` (`plugin-provider`), `bin/validate` (dist, package), check.yml `plugin` |
| R15: the prototype and the built view agree on every scenario | check.yml `oracle` (`prototype/oracle`) |
| The architecture test itself, offline, against the base on a pull request | check.yml `architecture` |
| The manifest against its schema; every part's file; skills well formed | `bin/validate` |
| Grants declared against grants used; modules listed, named and pure | `bin/validate` |
| `.tehas/tehas.toml`; exact pins with a lockfile; TypeScript 7.x; actions pinned by sha | `bin/validate` (`scripts/validate.ts`); `scripts/architecture.py` reads `.tehas/tehas.toml`'s `[standard]` and `[platform]` |
| Formatting and lint (the rules in `biome.json`) | `bin/validate`, check.yml `check` |
| Tests pass | `bin/test`, `bin/validate`, check.yml |
| R5, R6, R7, R9, R10, R15's order (prototype first); tests first; fail closed; no secrets; prose style; gates not edited | review (`docs/architecture-review.md`) |

`bin/validate` runs every check above but the oracle and ends `ready`, or
names the first thing to fix. check.yml runs the same steps, and the
oracle, on each pull request.

## The gate

```
bin/validate   # build, dist untracked, checks, release package, lint, tests, architecture, simulator
(cd prototype/oracle && npm ci && npm run test:both)   # the oracle
```

Run both before you say a change is done, and quote their last lines.

## Front end

Before you change a page or a view, and again in review, read the
[Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) 1.x
guides for the features you touch. Use existing code first, then what the
browser has natively. It is coding rule R16 of tehas-standard, which has the details.
Run its tool at an exact version, with `DISABLE_TELEMETRY=1`.

## Views, the port and presses

A view runs in the host's sandboxed frame and talks only on the one
MessagePort the host transfers on each frame load, never on
`parent.postMessage` (spec v2 part 6.3; the `port` handshake of rev 6:
the first message is `port`, and the view drops anything before it). It takes the first port
and ignores any other; a new load is a new port, and its old nonces are
dead. It sends `ready` and `press`, and gets `output`, `answer` and
`error`. The host issues each press's single-use nonce (`next` in `output`
and `answer`), caps message size and rate, and allows one press in flight;
a drop comes back as `error` (`too-large`, `too-many`, `busy`). `src/view/source.ts` is the one
module that talks on the port.

A press that acts as the person (an `issue:*` grant) gets a confirm the
host draws. This plugin's one press, `refresh`, acts as nobody and writes
only `/out`, so it needs none.

## Commits and releases

One logical change per commit, the subject a plain statement of what
changed, with no prefix and no issue number. A change that needs a minor or
major version bump carries a `Release: minor` or `Release: major` trailer;
anything else is a patch. On main, `bin/tag` tags the next version once
`bin/validate` says `ready`; `release.yml` runs it on each push.

## The signed list

A plugin of ours reaches factories through tehas's signed vetted list (spec
v2 part 4, tehas-factory#3302): open a pull request to the list's
repository that adds the plugin as `building`. A person reviews it; once it
is merged, the list's vetting workflow audits the pinned commit and signs
the entry when it passes. Nothing merges on its own: open a pull request
and stop.

## Appendix: TypeScript practice

Rules marked *lint* are in `biome.json`; the rest are for review.

- **Strict, no `any`, `unknown` at the edges** (*lint*: `noExplicitAny`;
  tsc: `strict`, `noUncheckedIndexedAccess`).
  `let parsed: unknown = JSON.parse(raw);`, then narrow it (`parse` in
  `src/view/host.model.ts`).
- **One type per seam.** `Reading` is the one shape of the snapshot the
  view draws.
- **Pure core, effects at the edge, host calls behind one module.**
  The driver's core in `host.ts` is pure; only `main.ts` calls `fs.read` or
  `fs.write` (and `model-pure` in `.tehas/architecture.toml` checks it).
- **Errors as values, no swallowed catch** (*lint*:
  `noEmptyBlockStatements`). `copy` returns `failed(why)`.
- **No default exports, small modules** (*lint*: `noDefaultExport`).
  `export function layout()`, one subject to a file.
- **Readonly and const, no global state** (*lint*: `useConst`,
  `noParameterAssign`; `.tehas/architecture.toml`'s `global-state` refuses a
  top-level `let` or `var`). `export const WORDS: readonly string[]`.
- **No clever generics** (review). A type parameter earns its place by
  having two callers; `Step<T>` does, a conditional type to save a line
  does not.
- **ISO dates at the seam.** `at: now.toISOString()`, never a local string.
- **Tests at the interface.** Test `run` with a JSON context and what it writes, on the
  stub, not a private helper.
