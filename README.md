# Hoststats Plugin (tehas-plugin-hoststats)

A [tehas](https://github.com/tehas-app/tehas) plugin: the machine the
factory runs on, as a view. It draws the readings (CPUs, load, CPU and
memory), the busiest processes and the factory's units, and calls a
snapshot older than 90 seconds stale. It is the Host panel of tehas 1.x,
which tehas 2.0 takes out of core, as a plugin. `tehas top` stays in core.

Under plugin spec v2 (revision 14) the plugin has no container and no
network of its own. tehas writes the host snapshot at `/feed/host.json`
(the `feed:host` input, the mount of tehas-factory#3372); a run reads it
and copies the bytes, unchanged, to `/out/host.json`. The view runs in the
host's sandboxed frame under `connect-src 'none'`, draws the snapshot the
host pushes over its port, and asks for a fresh reading with one press.

## What it asks

| Grant | What it opens |
| --- | --- |
| `view:host` | The one view, a dock panel |
| `feed:host` | The read of `/feed/host.json`, the host snapshot tehas samples |
| `action:refresh` | The view's press: one run that copies the snapshot now |
| `every:1m` | A timed run each minute, the shortest period a plugin with no model grant may ask |

Writing `/out` needs no grant, so the run's copy asks for nothing beyond
what is above. There is no `keep`: the plugin keeps no state, and its 1.x
refresh never wrote `/state`.

## When it runs

A timed run each minute (`every:1m`), a press of "refresh", or a run by
hand. Each run copies the snapshot. A timed run that stands for missed
dues copies once. The 1.x view polled its feed every 5 seconds; under
spec v2 the view fetches nothing, so the timed run takes the poll's place
at the spec's floor of one minute.

**Refresh** starts one run and shows that run's answer on the status line. It
does not redraw the snapshot: the view draws the first output the host sends
after the frame loads and drops every later one, a timed run's included, so
a newer reading needs a reload. That is a known fault of
`src/view/source.ts`, and stays until the view is next changed.

The view calls a snapshot older than 90 seconds stale; 1.x said 30, for
its 5-second poll. Timed runs land about 60 to 81 seconds apart, so a
reading stays live between them and turns stale only when a run is missed.

## Where it came from

The page and its styles are copied from tehas `host/fun/`, at commit
`f4759c1ab1b4b8984089cafc98371d8326ceeef1` of the branch
`refactor/coding-standard-v2`: `host-data.js`, `host-view.js`, the Host
section of `index.html`, `host-view.css` and the tokens of
`theme-beesknees26.css` that the page uses. The floor's chip is left out.
The fixture's shape follows `PUBLISHED` in `console/src/top.rs` on the same
commit.

The 1.x plugin kept the page in its repository and a refresh copied the
view's files to `/out`; tehas served them as the page. Spec v2 serves the
view from `dist/view/`, so the run's `/out` holds what the view draws: the
snapshot, byte for byte as the feed gave it. `tests/driver.test.ts` pins
those bytes; `tests/view.test.ts` draws the same snapshot twice, once with
the 1.x view code kept under `tests/golden/1x/` and once with the ported
view, and requires the panels to be equal.

## Layout

```
.tehas/                the standard, the toolchains, the pin, the architecture checks
tehas-plugin.json      the manifest (spec 2.0.0-r14)
src/driver/            the run: read /feed/host.json, write it to /out
src/view/              the Solid view: model, render, entry
types/                 tehas's generated types for the host API, vendored unchanged
sim/                   the stub and the scenarios, development only
prototype/             the view with sample data, and its oracle
tests/                 the tests, run by bin/test
dist/                  built by bin/build; never committed, shipped in the release package
schema/ scripts/ bin/  from tehas-plugin-example, the template
```

## The gate

```
bin/validate   # build, dist untracked, checks, release package, lint, tests, architecture, simulator
(cd prototype/oracle && npm ci && npm run test:both)   # the oracle
```

Develop on the simulator:

```
bin/sim                    # the ok scenario, with a Refresh button
bin/sim --scenario no-feed # the answer when there is no snapshot
```

**It waits for a source.** `/feed/host.json` is all this plugin reads, and no
tehas release writes it yet (tehas-factory#3372). Without it every run
answers that the feed is unreadable, and the view has nothing to draw.

**Not installable yet.** The tehas on `v2.1` reads manifest version 2
and refuses version 1 (tehas-factory#3417), and its manifest tests
already hold an earlier copy of this manifest as one it accepts. Nothing
runs the plugin yet: there is no operator, and `tehas plugin check` does
not exist. Develop and test on `bin/sim`, and don't install the plugin on
a factory.

`bin/validate` ends `ready`, or names the first thing to fix. The driver
and the tests type against `types/tehas.d.ts`, the file tehas generates
from its plugin world, vendored unchanged; `types/provenance.json` says
where it came from, and `tests/types.test.ts` fails when the two disagree.
To take a newer one, copy tehas's `api/tehas.d.ts` over it and update
the provenance in the same commit. Until tehas-factory#3297 lands its
fakes and `tehas plugin test`, the stub in `sim/stub/` stands in for them,
typed by the same file. Going live waits on the operator (#3298, #3300),
vetting and the signed list (#3301, #3302), the feed mount (#3372), and
the view wrapper (#3305, #3343); the plugin then floats, live from this
repository's vetted release package, with no tehas release needed.

## Releases

On main, `release.yml` runs `bin/tag` after `check` passes and pushes the
tag. It then builds `dist/` once from the tagged commit, packs the release
package `hoststats-<version>.plugin.tgz` with `bin/pack`, attests its
provenance, and attaches it to the tag's release (tehas-standard v3,
plugin standard §3a). The package holds `tehas-plugin.json`, `dist/`, the
skill files and `tehas-package.sha256`, the sha256 of each of them; the
package digest is that index's sha256, and it is what a host approves and
runs. `dist/` is never committed: `bin/validate` and `check` refuse a
tracked `dist/`. `bin/pack <version>` packs one locally, and
`bin/pack --check <file>` checks one.

## Licence

Apache-2.0, in `LICENSE` and `NOTICE`.
