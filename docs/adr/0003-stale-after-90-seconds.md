---
status: accepted
date: 2026-11-30
---

# The view calls a snapshot stale after 90 seconds

Kind: explanation

A decision record (MADR 4.0).

## Context and Problem Statement

1.x called a snapshot stale after 30 seconds, for its 5-second poll. Timed
`every:1m` runs land about 60 to 81 seconds apart. At 30 seconds the view
showed STALE for more than half of each cycle.

## Considered Options

* 90 seconds, past the longest gap between two timed runs.
* 30 seconds, as in 1.x.

## Decision Outcome

Chosen option: "90 seconds" (`STALE_AFTER` in `src/view/host.model.ts`),
because a reading then stays live between runs and turns stale only when a
run is missed.

### Consequences

* Good, because STALE now means a run was missed.
* Bad, because a missed run shows up to 90 seconds late.
