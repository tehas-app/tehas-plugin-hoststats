# The architecture of hoststats

Kind: explanation

The repository's architecture description, after arc42 (tehas-standard
std4, repository conventions section 2.1). Sections 2, 4, 6, 7, 11 and 12
are left out; section 11 would list counts above zero, and there are none.

## 1. Introduction and goals

hoststats is a tehas plugin: the machine the factory runs on, as a dock
view. It draws the host's readings (CPUs, load, CPU and memory), its
busiest processes and the factory's units, and calls a reading older than
90 seconds stale. It is the Host panel of tehas 1.x, taken out of core.

Stakeholders: the people who run a factory and look at its host; tehas,
which samples the host, runs the plugin and frames its view.

Quality goals:

1. **Safe to run.** The driver reaches only the `tehas` module; the view
   reaches nothing but its port. It asks the least: `view:host`,
   `feed:host`, `action:refresh`, `every:1m`.
2. **True to the host.** What the view draws is the snapshot tehas wrote,
   copied byte for byte; a reading that is old says so.
3. **One change, one place.** Each piece of knowledge has one owner, and the
   architecture test holds it there.

## 3. Context and scope

hoststats has no external API of its own: no CLI, no HTTP route, no file
format another part reads, no public item (contracts std4 C1). It has no
`docs/contract.md`, no `api/` and no surface step. Its manifest `actions`
and its `/out/host.json` are read only by its own view; whether a plugin's
actions and outputs count as an external API, std4 does not say (an open
question to the standard).

It reads two surfaces tehas owns:

| Surface | Owner | What hoststats takes from it |
| --- | --- | --- |
| The plugin host API (`tehas` module: `fs.read`, `fs.write`, `log`) | tehas | the feed read, the output write, the log line |
| The feed mount `/feed/host.json` (`feed:host`, tehas-factory#3372) | tehas | the host snapshot, as tehas samples it |
| The view's frame and port (spec v2 part 6.3) | tehas | one port per load: `output`, `answer`, `error` in; `ready`, `press` out |
| The kit's Solid (`solid-js`, `@solidjs/web`, mapped by the host) | tehas | the view's drawing |

Context, at the C4 context level:

```mermaid
flowchart LR
  person([a person]) -->|looks at the dock| page[tehas page]
  page -->|frames| view[hoststats view]
  tehas[tehas] -->|timed run, press| driver[hoststats driver]
  driver -->|fs.read| feed[/feed/host.json/]
  driver -->|fs.write| out[/out/host.json/]
  out -->|pushed on the port| view
```

## 5. Building block view

### 5.1 Modules

| Module | What it knows |
| --- | --- |
| `src/driver/host.ts` | the driver's pure core: the feed's and the output's file names, the action's name, the answer's shape, whether a press is the refresh |
| `src/driver/main.ts` | the one shell: every host call (`fs.read`, `fs.write`, `log`), driven by `run(raw)`, the context as JSON text in and the answer as JSON text out |
| `src/view/source.ts` | the port: the handshake, the messages, the nonces |
| `src/view/host.model.ts` | the view's pure model: the snapshot parsed into a `Reading`, the figures and lines the page draws |
| `src/view/host.render.tsx` | the one drawing file, in Solid JSX |
| `src/view/element.ts`, `src/view/host.ts` | the custom element and the view's entry |

### 5.2 The knowledge map

Each piece of knowledge, its owner, where else it is known, and the check
that holds it there (counts from `.tehas/architecture.toml`).

| Knowledge | Owner | Also known in | Check, count |
| --- | --- | --- | --- |
| The feed mount `/feed/host.json` | `src/driver/host.ts` | nowhere in `src/` | `feed-path`, 0 |
| The output file `/out/host.json`, which the view reads by its bare name `host.json` below the out folder | `src/driver/host.ts` | `src/view/host.model.ts` (departure D1), as the bare name | `out-path`, 0, for the driver's full path; `tests/agreement.test.ts` for the view's bare name |
| The action's name `refresh` | `src/driver/host.ts` | `src/view/host.model.ts` (D1); `tehas-plugin.json` declares it | `refresh-action`, 0 |
| The refresh answer's shape (`ok` with `bytes`, `failed` with `why`) | `src/driver/host.ts` (`Answer`, `ok`, `failed`) | `src/view/host.model.ts` (`RefreshAnswer`, `isRefreshAnswer`, D1) | `tests/agreement.test.ts`: the two types are one type, and the view takes every answer the driver gives and nothing else |
| The host snapshot's shape | `src/view/host.model.ts` (`parse`) | `tests/fixtures/host.json`, the sample | `untyped`, 0 |
| The port's messages and nonces | `src/view/source.ts` | the simulator's stub host (`sim/gate.ts`) | `kit-own-fetch`, 0 |
| Host calls | `src/driver/main.ts` | nowhere | `model-pure`, 0; `driver-imports`, 0 |
| Model providers | nowhere (no model use) | nowhere | `plugin-provider`, 0 |

### 5.3 Ports, adapters and fakes

| Port | Adapter | Fake |
| --- | --- | --- |
| The host API (`tehas` module) | the host itself; `types/tehas.d.ts`, tehas's generated file, types it | `sim/stub/tehas.ts`, typed by the same file (`tests/types.test.ts`), refusing with the host's error cases, and with the three input states: `not-granted`, `missing` (no input), the input |
| The view's port to its host element | `src/view/source.ts` | `sim/gate.ts` in the browser tests; `prototype/oracle/built/page.mjs` in the oracle |

## 8. Crosscutting concepts

### 8.1 Departures

Each departure from a rule of the standard, with its reason and what ends it.

| | Rule | Departure | Reason | Ends when |
| --- | --- | --- | --- | --- |
| D1 | R1 | the output file, `refresh` and the refresh answer's shape are written in two modules, the driver's core and the view's model; the driver writes `/out/host.json` and the view reads the same file by its bare name `host.json`, as the host names a run's output files to a view; `out-path` holds the full path to the driver's core and `refresh-action` allows both modules and no other, while the view's bare name is guarded by `tests/agreement.test.ts`, not by `out-path`: the test fails when the two disagree on any of the three (a mutant of either side is caught) | the driver and the view are built apart, and a view may import only its own `dist/view/` files (plugin standard std4 section 7), so they share no module | the build compiles one shared module into both outputs, or the host passes the output's name to the view |
| D2 | R11, R15 | the view defines its own element (`src/view/element.ts`) instead of the kit's `island()`, talks on its own port module (`src/view/source.ts`) instead of the kit's `feed.js` and `press.js`, and keeps its own tokens (`src/view/theme.css`) instead of `kit.css` and the `tehas-` properties; the prototype draws without the kit | tehas does not offer its kit to plugin views yet | tehas-factory#3305 ships the kit to plugin views |
| D3 | R12, A1, A2 | the host's functions and the driver's export `run(ctx: string): string` are typed by tehas's generated `tehas.d.ts` (`types/tehas.d.ts`, vendored unchanged from the v2.1.0-beta.3 tree), but the context's shape, `Ctx`, is declared in `src/driver/host.ts` after `api/plugin-ctx.schema.json`, of which the driver reads only `trigger`; there is no `solid.d.ts` or `kit.d.ts` from the host, so the view types against `@solidjs/web` at the kit's version | tehas publishes the context as a schema but no TypeScript type of it, and does not offer its kit's types to plugin views | tehas-factory#3305 for the kit's types |
| D4 | R13 | the models' and the driver's tests run in Node on the stub (`bin/test`), not as `dist/test/` in the engine | `tehas plugin test` does not exist yet | tehas-factory#3297 |
| D5 | R14, plugin standard sections 4 and 13 | the manifest is checked against a copy of the schema (`schema/manifest.schema.json`), not the host's `api/` schema, and the `plugin` job's `tehas plugin check` is a placeholder that does not fail | tehas does not publish the schema or the command yet | tehas-factory#3301 and #3297 |
| D6 | A5 | no end-to-end run against a real or fixture host before a tag; only the simulator | no tehas release runs `"plugin": 2` plugins yet | a tehas release runs plugin v2 |
| D7 | R12 | the shell escape count (`sh-escape`, on `bin/*`) and the TypeScript escape count of the tooling outside `src/` (`tools-ts-escape`) are filed under R4 | in a plugin the script reads R12's checks in `src/` only, where there is no shell and no tooling, so under R12 these counts would be lost | the standard says how a plugin counts its tooling |
| D9 | repository conventions section 3 | only the `architecture` job installs nothing, and it fetches only the standard's latest std4 stamp (repository conventions section 1.3). `types`, `plugin`, `check` and `oracle` run `npm ci`, which installs the pinned tools from the npm registry by lockfile, and `check` also installs the Chromium build its locked Playwright names, with that browser's system libraries. Nothing else is fetched | a JavaScript plugin's compiler, linter, test runner and browser are packages; with no install there is nothing to type check, build or test | the standard says how a JavaScript plugin installs its tools, or the runner image carries them |

### 8.2 Fail closed

A press of an action this driver does not have throws (`src/driver/main.ts`);
a feed it cannot read or an output it cannot write is a `failed` answer,
logged once. The view refuses an output that is not JSON or not an object,
and an answer that is not a refresh answer, and says so.

## 9. Architecture decisions

* [0001](adr/0001-copy-the-feed-unchanged.md): the run copies the host snapshot to /out byte for byte
* [0002](adr/0002-a-timed-run-in-place-of-the-poll.md): a timed run each minute takes the place of the view's poll
* [0003](adr/0003-stale-after-90-seconds.md): the view calls a snapshot stale after 90 seconds
* [0004](adr/0004-stand-ins-until-the-host-ships.md): stand-ins for the host's types, schemas, checks and kit until tehas ships them

## 10. Quality requirements

The grades, appended, never rewritten (repository conventions section 6).
Each band names its evidence.

### 2026-12-04, at adoption of v3 (proposed by the author; to be scored by someone who sees only the code and the rubric, and confirmed by a person)

| Rule | Band | Evidence |
| --- | --- | --- |
| R1 | mostly | `feed-path`, `out-path`, `refresh-action` at 0; the names and the answer's shape known twice, listed as D1 and held together by `tests/agreement.test.ts` |
| R2 | met | no supplier; host calls only through `tehas`; `driver-network` 0 |
| R3 | met | `src/driver/host.ts` pure, `src/driver/main.ts` the one shell; `model-pure` 0 |
| R4 | mostly | the snapshot parsed once into `Reading` (`src/view/host.model.ts`); `untyped` 0; `Ctx` hand-declared (D3) |
| R5 | mostly | `public-items` report; modules by knowledge |
| R6 | met | read and write failures become `failed` answers, logged once (`src/driver/main.ts`); `tests/driver.test.ts` |
| R7 | met | `tests/driver.test.ts` runs `run` on the stub, with the context as JSON text; `tests/model.test.ts`, `tests/view.test.ts` |
| R8 | met | `driver-imports`, `computed-import`, `kit-solid-import` at 0 |
| R9 | met | no external API (section 3), nothing frozen |
| R10 | met | single-purpose pull requests |
| R11 | partial | Solid only from the host's map, `kit-*` and `vendor-unlisted` at 0; own element, port module and tokens (D2) |
| R12 | mostly | `types` job: tsc 7.0.2 strict, and shellcheck on `bin/`; the strict family held on by `scripts/validate.ts`; `ts-strict`, `ts-escape`, `py-escape` at 0; the host's types are a stand-in (D3) |
| R13 | mostly | the models pure and tested; not in the engine (D4) |
| R14 | partial | `plugin` job builds `dist/`, refuses it tracked and packs the release package; `plugin-provider` 0; `tehas plugin check` and the host's schema missing (D5) |
| R15 | mostly | `prototype/index.html`, five scenarios in `prototype/oracle/scenarios.js`, the `oracle` job on the prototype and the built view; the prototype draws without the kit (D2) |

Pass lines: **adopting** (every rule at `partial` or better, the
architecture test in CI, the knowledge map written). Not yet
**conformant**: R1, R4, R11, R12, R13, R14 and R15 are below `met`; R11 to
R15 wait on tehas-factory#3297, #3301 and #3305.

### 2026-12-08, at the std4 line (no grade stands yet)

The std4 line adds R16 (coding standard std4 section 4) and asks the
proofs question in review (repository conventions section 5). The table
above grades R1 to R15 at the v3 adoption and stands as it was. No std4
grade stands yet; a grading round is pending.
