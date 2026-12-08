---
status: accepted
date: 2026-12-04
---

# Stand-ins for the host's types, schemas, checks and kit until tehas ships them

Kind: explanation

A decision record (MADR 4.0).

## Context and Problem Statement

Coding standard v3 asks a plugin to type against the host's generated
`tehas.d.ts` and the kit's types (R12), to run its tests in the engine
(R13), to check its manifest against the host's schema and run
`tehas plugin check` in CI (R14), and to draw on the kit (R11). tehas does
not ship any of these to plugins yet (tehas-factory#3297, #3301, #3305).

## Considered Options

* Keep stand-ins of our own, each marked with the issue that replaces it,
  and write each as a departure.
* Wait for the host before taking v3.

## Decision Outcome

Chosen option: "stand-ins, written as departures", because the rest of v3
can be met and checked now. The stand-ins are `src/tehas.d.ts`,
`schema/manifest.schema.json`, the tests on the stub in `node --test`,
`src/view/element.ts` in place of the kit's `island()`, `src/view/source.ts`
in place of the kit's `feed.js` and `press.js`, and `src/view/theme.css` in
place of `kit.css`. Each is listed in docs/architecture.md, section 8, with
the issue that ends it.

### Consequences

* Good, because the plugin is at v3 and its architecture test is green.
* Bad, because R11, R12, R13 and R14 stay below `met` until tehas ships,
  so the plugin is adopting, not conformant.

### Later

* 2026-12-04: tehas publishes its generated `tehas.d.ts`
  (tehas-factory#3297), so `src/tehas.d.ts` is gone and `types/tehas.d.ts`,
  tehas's file vendored unchanged, types the driver and the stub. The
  other stand-ins stay.
