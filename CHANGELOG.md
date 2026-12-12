# Changelog

## Unreleased

- Ported to the frozen 2.1 plugin API (tehas v2.1.0-beta.3). The manifest
  pins spec 2.0.0-r14. The driver's `run` takes the context as JSON text
  and returns the answer as JSON text; it reads only `trigger`, and a
  word it does not know reads as unknown, so it no longer refuses a press
  by action name. The view's refresh button uses an inline handler, which
  the kit's Solid supports, reads the snapshot as `host.json` in the run's
  output (the file the driver writes at the out folder), takes a null run
  and ignores the `context` message. `types/tehas.d.ts` is the beta.3 file.
  Runtime behaviour is not proven: beta.3 ships no operator.
- Release packages (tehas-standard v3, plugin standard §3a). `dist/` is
  no longer committed: it is in `.gitignore`, and `bin/validate` and
  check.yml refuse a tracked `dist/`. `bin/pack <version>` packs the
  manifest, `dist/`, the named skill files and the index
  `tehas-package.sha256` into `build/release/<name>-<version>.plugin.tgz`,
  reproducibly (ustar, sorted, times and owners 0, gzip with no name), and
  `bin/pack --check <file>` checks one against the standard's archive
  rules and this tree's manifest. `bin/validate` packs one on every run.
  release.yml, after tagging, builds `dist/` fresh from the tagged
  commit, packs it, attests its provenance and attaches it to the tag's
  release with `scripts/release.mjs`, which never replaces a package
  already there. The `oracle` job builds `dist/` before it runs the
  scenarios on the built view. The architecture test's checks read `src/`
  only; `bin/build` vets the built `dist/`.
- The driver and the tests type against tehas's generated `tehas.d.ts`,
  vendored unchanged in `types/`, in place of the hand-written stand-in.
  The driver logs through `log.log`, and a failed read or write answers
  with the host error's case and text (`not-granted: ...`, `missing:
  ...`), which the host passes as the payload of what it throws. The stub
  refuses the same way and is held to the generated types.
- The README says what tehas reads today: manifest version 2, with no
  operator and no `tehas plugin check` yet.
- Moves to tehas-standard v3: the pointer and the architecture checks
  are in `.tehas/`, the v3 architecture script is pinned by its sha256,
  CI runs the `architecture` and `oracle` jobs, the view has a prototype
  and an oracle, and `docs/architecture.md` writes the knowledge map, the
  departures and the grade.
- The view parses the host snapshot once, where it enters, into a typed
  reading; what it draws is unchanged.
- The view calls a snapshot stale after 90 seconds, not 30, so a panel
  fed by the `every:1m` timed runs stays live between runs.
- A timed run each minute: the manifest asks `every:1m`, and each timed
  run copies the snapshot as a press does. A run that stands for missed
  dues copies once. The simulator plays a timed run and a press.
- The manifest says `"spec": "2.0.0-r11"`, and `bin/validate` checks the
  revision 10 grammar of `every:`, `clock:` and `live:`, the same for an
  ordinary plugin in revision 11. The build and validator tooling follows
  tehas-plugin-example's.
- Ported to plugin spec v2, revision 8, on the tehas-plugin-example
  template: no container and no network, the driver reads the
  `feed:host` input at `/feed/host.json` and copies it, unchanged, to
  `/out/host.json`, and the view draws the snapshot over its port under
  `connect-src 'none'` and asks for a fresh reading with one press.
- Tests first, on the template's stub: the pass-through golden pins the
  bytes of `/out/host.json`, and the view's panel is checked against the
  1.x view drawing the same snapshot (the 1.x view code is kept under
  `tests/golden/1x/`).
- The 1.x refresh, Dockerfile and manifest are gone; the 5-second feed
  poll goes with them.

## 1.x

- The 1.x plugin: a refresh copied the view's files to `/out`, and the
  page read `/_feed/host.json` through the gate every 5 seconds. See the
  history before this port.
