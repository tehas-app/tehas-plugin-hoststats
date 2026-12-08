---
status: accepted
date: 2026-11-26
---

# The run copies the host snapshot to /out byte for byte

Kind: explanation

A decision record (MADR 4.0).

## Context and Problem Statement

The 1.x plugin's refresh filled `/out` with the view's files, which tehas
served as the page. Under plugin spec v2 the view is served from
`dist/view/` and fetches nothing (`connect-src 'none'`); it draws only what
the host pushes on its port, the last run's output. tehas writes the host
snapshot at `/feed/host.json` (the `feed:host` input). What should a run
write, and in what shape?

## Considered Options

* Copy the feed's bytes unchanged to `/out/host.json`.
* Parse the feed in the driver and write a shape of the plugin's own.

## Decision Outcome

Chosen option: "copy the bytes unchanged", because the feed is the host's
shape and the view already parses it where it enters (`fromOutput` in
`src/view/host.model.ts`). A second shape would be a second owner of the
same knowledge (R1), and the driver stays a copy with one decision
(`src/driver/host.ts`).

### Consequences

* Good, because `tests/driver.test.ts` pins the written bytes to the
  fixture's hash, so a change to the copy shows.
* Bad, because the run's output path and the press's name are known to the
  driver and the view both (docs/architecture.md, section 8).
