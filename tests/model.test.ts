// The host view's pure model, without a browser: the figures the 1.x view
// drew (test/data.test.mjs is the source of these cases, minus its poll
// rules, which the port drops), and the new Step states of the round trip:
// the snapshot in the host's output and the refresh press's answer.
//
// TODO(#3297): moves to `tehas plugin test` with the driver's tests.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  agoText,
  fromAnswer,
  fromOutput,
  lastReading,
  layout,
  MISSING,
  OUT,
  parse,
  reading,
  refreshLine,
  type Seen,
  STALE_AFTER,
  snapshot,
  uptime,
  waiting,
} from "#dist/view/host.model.js";

// Compiled, this file runs from build/js/tests/: three up is the repository.
const root = path.resolve(import.meta.dirname, "..", "..", "..");
const host = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "host.json"), "utf8")) as Record<string, unknown>;
const AT = Date.parse(host.generatedAt as string);
const files = (f: Record<string, string>) => ({ state: "ok" as const, value: f });
const seen = (output: Seen["output"], press: Seen["press"]): Seen => ({ output, press });
// The view draws a Reading: the snapshot parsed once, where it enters.
const at = (file: unknown, nowMs: number) => layout(parse(file), nowMs);

test("the fixture holds only the published keys", () => {
  assert.deepEqual(Object.keys(host).sort(), ["cycle", "energy", "factory", "generatedAt", "host", "queue", "units"]);
});

test("the readings: cpus, load, cpu and memory with their gauges", () => {
  const v = at(host, AT + 4000);
  assert.equal(v.state, "live");
  assert.equal(v.present, true);
  assert.equal(v.ageSeconds, 4);
  assert.equal(v.cpus, "8 CPUs");
  assert.deepEqual(v.load, ["1.20", "0.90", "0.70"]);
  assert.equal(v.cpu, "18.5%");
  assert.equal(v.cpuFilled, 2);
  assert.deepEqual(v.memory, { used: "12000", total: "32000", percent: 38, filled: 4 });
  assert.equal(v.label, "Host: 8 cpus, using 18.5% of its cpus.");
});

test('the processes as the feed orders them, a row with no name left out, no reading as "--"', () => {
  const v = at(host, AT);
  assert.deepEqual(v.rows, [
    { pid: 300, name: "agent", cpu: "40%", mem: "7.3%", up: "16 min" },
    { pid: 200, name: "tehas-cycle", cpu: "2%", mem: "4.9%", up: "1 min" },
    { pid: 100, name: "systemd", cpu: "--", mem: "1.8%", up: "1 d" },
  ]);
});

test("the units: name, installed, state and the next firing", () => {
  assert.deepEqual(at(host, AT).units, [
    { name: "tehas-dispatch.timer", installed: "enabled", state: "active", next: "12:02:00" },
    { name: "tehas-cycle@41.service", installed: "-", state: "active", next: "" },
  ]);
});

// every:1m runs land about 60 to 81 s apart, so a reading stays live between them.
test("a snapshot older than 90 seconds is stale", () => {
  assert.equal(STALE_AFTER, 90);
  assert.equal(at(host, AT + 81000).state, "live");
  assert.equal(at(host, AT + 90000).state, "live");
  const v = at(host, AT + 91000);
  assert.equal(v.state, "stale");
  assert.equal(v.label, "Host: 8 cpus, no recent reading of /proc.");
  assert.equal(agoText(v.ageSeconds), "2 min ago");
  assert.equal(agoText(at(host, AT + 31000).ageSeconds), "just now");
  assert.equal(agoText(at(host, AT + 600000).ageSeconds), "10 min ago");
  assert.equal(lastReading(at(host, AT)), "");
  assert.equal(lastReading(at(host, AT + 3600000)), "last reading 60 min ago");
  assert.equal(lastReading(at(host, AT + 7200000)), "last reading 2 h ago");
});

test("a feed with no host section, or no time, is stale and draws empty", () => {
  for (const file of [{}, null, { ...host, host: null }, { ...host, generatedAt: "x" }]) assert.equal(at(file, AT).state, "stale");
  const v = at({}, AT);
  assert.equal(v.present, false);
  assert.equal(v.ageSeconds, null);
  assert.deepEqual(v.rows, []);
  assert.deepEqual(v.units, []);
  assert.equal(v.memory, null);
});

test("a longer list is cut to what the page draws, and names to 64 characters", () => {
  const many = {
    ...host,
    host: { ...(host.host as Record<string, unknown>), processes: Array.from({ length: 40 }, (_, i) => ({ pid: i + 1, name: "p".repeat(100) })) },
    units: Array.from({ length: 50 }, (_, i) => ({ id: `u${i}.service` })),
  };
  const v = at(many, AT);
  assert.equal(v.rows.length, 15);
  assert.equal(v.rows[0]?.name.length, 64);
  assert.equal(v.units.length, 30);
});

test("the snapshot parsed: the fields the view reads, typed; unknown ones and wrong kinds dropped", () => {
  const r = parse(host);
  assert.equal(r.generatedMs, AT);
  assert.deepEqual(r.host?.load, [1.2, 0.9, 0.7]);
  assert.equal(r.host?.totalMb, 32000);
  assert.deepEqual(
    r.host?.processes.map((p) => p.pid),
    [300, 200, 100],
  );
  assert.equal(r.host?.processes[2]?.cpuPercent, null);
  assert.deepEqual(r.units[1], { id: "tehas-cycle@41.service", unitFileState: "", activeState: "active", next: "" });
  assert.deepEqual(parse({ generatedAt: "x", host: { cpus: "8", load: [1, 2] }, units: "none" }), {
    generatedMs: null,
    host: { cpus: null, cpuPercent: null, load: null, totalMb: null, usedMb: null, processes: [] },
    units: [],
  });
  assert.deepEqual(parse(null), { generatedMs: null, host: null, units: [] });
});

test("uptime reads in the coarsest unit", () => {
  assert.deepEqual([30, 61, 3600, 90000, -1, null].map(uptime), ["30 s", "1 min", "1 h", "1 d", "-", "-"]);
});

test("the output: the snapshot, none yet, and each way it can be wrong", () => {
  assert.deepEqual(fromOutput(files({ [OUT]: JSON.stringify(host) })), { state: "ok", value: parse(host) });
  assert.deepEqual(fromOutput(files({})), { state: "failed", why: MISSING });
  assert.deepEqual(fromOutput(files({ [OUT]: "{" })), { state: "failed", why: `${OUT} is not JSON` });
  assert.deepEqual(fromOutput(files({ [OUT]: "[]" })), { state: "failed", why: `${OUT} is not a host snapshot` });
  assert.deepEqual(fromOutput({ state: "failed", why: "down: test-error" }), { state: "failed", why: "down: test-error" });
});

test("the press's answer: ok with its bytes, failed with its why, and anything else refused", () => {
  assert.deepEqual(fromAnswer({ state: "ok", value: { state: "ok", bytes: 2048 } }), { state: "ok", value: { state: "ok", bytes: 2048 } });
  assert.deepEqual(fromAnswer({ state: "ok", value: { state: "failed", why: "the feed is unreadable: test-why" } }), {
    state: "ok",
    value: { state: "failed", why: "the feed is unreadable: test-why" },
  });
  assert.deepEqual(fromAnswer({ state: "ok", value: 42 }), { state: "failed", why: "not a refresh answer" });
  assert.deepEqual(fromAnswer({ state: "ok", value: { state: "ok" } }), { state: "failed", why: "not a refresh answer" });
  assert.deepEqual(fromAnswer({ state: "failed", why: "busy: test-error" }), { state: "failed", why: "busy: test-error" });
});

test("what has been seen: nothing until the output answers", () => {
  assert.deepEqual(waiting, { output: { state: "waiting" }, press: { state: "waiting" } });
  assert.equal(snapshot(waiting), null);
  const snap = parse(host);
  assert.equal(snapshot(seen({ state: "ok", value: snap }, waiting.press)), snap);
  assert.equal(snapshot(seen({ state: "failed", why: MISSING }, waiting.press)), null);
});

test("the status lines: loading, no reading, the host's reason, and the refresh's own", () => {
  assert.equal(reading(waiting), "Reading the host feed.");
  assert.equal(reading(seen({ state: "failed", why: MISSING }, waiting.press)), "No host reading: tehas is not sampling the host for this plugin.");
  assert.equal(
    reading(seen({ state: "failed", why: "down: test-error: the plugin is not running" }, waiting.press)),
    "No host reading: down: test-error: the plugin is not running.",
  );
  assert.equal(reading(seen({ state: "ok", value: parse(host) }, waiting.press)), "");
  assert.equal(refreshLine(waiting), "");
  const out = { state: "ok" as const, value: parse(host) };
  assert.equal(refreshLine(seen(out, { state: "waiting" })), "Reading the host feed.");
  assert.equal(refreshLine(seen(out, { state: "ok", value: { state: "ok", bytes: 2048 } })), "Refreshed: 2048 bytes.");
  assert.equal(refreshLine(seen(out, { state: "failed", why: "busy: test-error" })), "Refresh failed: busy: test-error.");
});
