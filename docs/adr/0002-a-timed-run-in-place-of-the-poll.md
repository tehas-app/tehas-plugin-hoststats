---
status: accepted
date: 2026-11-30
---

# A timed run each minute takes the place of the view's poll

Kind: explanation

A decision record (MADR 4.0).

## Context and Problem Statement

The 1.x view polled its feed every 5 seconds. A plugin view under spec v2
fetches nothing and talks only on its port, so it cannot poll. How does the
drawn snapshot stay fresh?

## Considered Options

* A timed run, `every:1m`, the shortest period a plugin with no model grant
  may ask, plus the Refresh press.
* The Refresh press alone.

## Decision Outcome

Chosen option: "a timed run each minute and the press", because a reading
then refreshes on its own at the spec's floor, and a person can still ask
for one now. The manifest asks `every:1m` and `action:refresh`.

### Consequences

* Good, because each run copies once, also when it stands for missed dues.
* Bad, because a reading is up to a minute old where 1.x showed seconds.
