// The driver and the view agree on what they share (departure D1): the
// output file's name, the action's name and the refresh answer's shape. The
// two are built apart and share no module (plugin standard v3 section 7), so
// each writes these down; this test holds the two copies together, and the
// manifest's one action to them. The mutants below change one side each and
// must be caught, so a check that stops comparing fails here too.
//
// TODO(#3297): moves to `tehas plugin test` with the driver's tests.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { type Answer, OUT as DRIVER_OUT, REFRESH as DRIVER_REFRESH, FEED, failed, ok } from "#dist/driver/host.js";
import { run } from "#dist/driver/main.js";
import { drive, outName } from "../sim/drive.ts";
import { isRefreshAnswer, type RefreshAnswer, OUT as VIEW_OUT, REFRESH as VIEW_REFRESH } from "#dist/view/host.model.js";
import { root } from "../sim/root.ts";
import { stand } from "../sim/stub/state.ts";

/** What the driver writes down: the names, and the answers it gives. */
interface DriverSide {
  out: string;
  refresh: string;
  answers: readonly unknown[];
}
/** What the view writes down: the names, and which answers it takes. */
interface ViewSide {
  out: string;
  refresh: string;
  accepts: (v: unknown) => boolean;
}

// Values the driver never answers. A view that takes one of them reads a
// shape the driver does not have.
const NOT_ANSWERS: readonly unknown[] = [
  null,
  "ok",
  { bytes: 1 },
  { state: "ok" },
  { state: "ok", bytes: "1" },
  { state: "ok", size: 1 },
  { state: "failed" },
  { state: "failed", why: 1 },
  { state: "done", bytes: 1 },
];

/** Where the two sides, and the manifest, disagree; none when they agree. */
function disagreements(driver: DriverSide, view: ViewSide, actions: readonly string[]): string[] {
  const found: string[] = [];
  if (driver.out !== view.out) found.push(`output file: driver ${driver.out}, view ${view.out}`);
  if (driver.refresh !== view.refresh) found.push(`action: driver ${driver.refresh}, view ${view.refresh}`);
  if (actions.length !== 1 || actions[0] !== driver.refresh) found.push(`manifest actions ${JSON.stringify(actions)}, driver ${driver.refresh}`);
  for (const a of driver.answers) if (!view.accepts(a)) found.push(`the view refuses the driver's answer ${JSON.stringify(a)}`);
  for (const a of NOT_ANSWERS) if (view.accepts(a)) found.push(`the view takes ${JSON.stringify(a)}, which the driver never answers`);
  return found;
}

// The answers the driver gives: from its constructors, and from real runs on
// the stub (a copy done, a feed missing).
function driverAnswers(): unknown[] {
  stand.files.set(FEED, new TextEncoder().encode('{"host":{}}'));
  const done = drive(run, { trigger: "press" });
  stand.files.delete(FEED);
  const missing = drive(run, { trigger: "press" });
  return [ok(0), ok(2048), failed("test-why"), done, missing];
}

const manifestActions = (): string[] => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "tehas-plugin.json"), "utf8")) as { actions?: Record<string, unknown> };
  return Object.keys(manifest.actions ?? {});
};

// The two declared types are one type: a field added, renamed or retyped on
// either side stops this file compiling, so bin/test fails before it runs.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sameType: Same<Answer, RefreshAnswer> = true;

beforeEach(() => stand.reset());

const driverSide = (): DriverSide => ({ out: outName(DRIVER_OUT) ?? DRIVER_OUT, refresh: DRIVER_REFRESH, answers: driverAnswers() });
const viewSide: ViewSide = { out: VIEW_OUT, refresh: VIEW_REFRESH, accepts: isRefreshAnswer };

test("the driver and the view agree: the output file, the action's name and the answer's shape", () => {
  assert.equal(sameType, true);
  assert.deepEqual(disagreements(driverSide(), viewSide, manifestActions()), []);
});

test("a mutant on either side is caught: each changes one thing the two share", () => {
  const driver = driverSide();
  const actions = manifestActions();
  const mutants: [string, DriverSide, ViewSide][] = [
    ["the driver writes another output file", { ...driver, out: "hosts.json" }, viewSide],
    ["the view reads another output file", driver, { ...viewSide, out: "hosts.json" }],
    ["the driver names the action differently", { ...driver, refresh: "reload" }, viewSide],
    ["the view presses another action", driver, { ...viewSide, refresh: "Refresh" }],
    ["the driver answers size for bytes", { ...driver, answers: [{ state: "ok", size: 2048 }] }, viewSide],
    ["the driver answers reason for why", { ...driver, answers: [{ state: "failed", reason: "test-why" }] }, viewSide],
    ["the view wants size for bytes", driver, { ...viewSide, accepts: (v) => isRefreshAnswer(v) && !("bytes" in (v as object)) }],
    ["the view takes any object", driver, { ...viewSide, accepts: (v) => typeof v === "object" && v !== null }],
  ];
  for (const [name, d, v] of mutants) assert.notDeepEqual(disagreements(d, v, actions), [], name);
});
