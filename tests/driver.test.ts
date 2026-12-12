// The driver: one run copies the feed snapshot to /out unchanged. The
// byte-for-byte golden: /out/host.json is exactly the bytes the stub feed
// held, and the 1.x fixture's own hash is pinned, so a snapshot that
// drifted on the way through the run fails here.
//
// TODO(#3297): these move to src/test/, build to dist/test/ and run under
// `tehas plugin test` in the engine, against tehas's fakes, with its
// test()/assert API in place of node:test.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Answer, FEED, OUT, REFRESH } from "#dist/driver/host.js";
import { run } from "#dist/driver/main.js";
import { drive } from "../sim/drive.ts";
import { stand } from "../sim/stub/state.ts";

// Tests run from build/js/tests/, three levels under the repository root.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const FIXTURE = fs.readFileSync(path.join(root, "tests", "fixtures", "host.json"));
/** sha256 of the fixture: the golden. The bytes the run writes must hash here. */
const FIXTURE_SHA256 = "cfb9861420511a27f388894aaf0cda80e6d4ed5888eb7be64763c3262a91f271";

const putFeed = (bytes: Uint8Array) => stand.files.set(FEED, bytes);
const outBytes = () => stand.files.get(OUT);

beforeEach(() => stand.reset());

test("a run copies the snapshot to /out byte for byte", () => {
  putFeed(FIXTURE);
  drive(run, { trigger: "once" });
  const got = outBytes();
  assert.ok(got, "the run wrote nothing");
  assert.deepEqual([...got], [...FIXTURE]);
});

test("the golden: what the run wrote hashes to the fixture's hash", async () => {
  putFeed(FIXTURE);
  drive(run, { trigger: "once" });
  const got = outBytes();
  assert.ok(got, "the run wrote nothing");
  const digest = await crypto.subtle.digest("SHA-256", got as unknown as ArrayBuffer);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(hex, FIXTURE_SHA256);
});

test("the refresh press answers the copy, with its size", () => {
  putFeed(FIXTURE);
  const answer = drive(run, { trigger: "press" });
  assert.deepEqual(answer, { state: "ok", bytes: FIXTURE.length });
  assert.equal(stand.files.size, 2, "a press writes /out and nothing else");
});

test("every trigger copies: the press answers, the others write quietly", () => {
  putFeed(FIXTURE);
  for (const ctx of [{ trigger: "banana" }, { trigger: "once" }, { trigger: "clock" }, { trigger: "press" }]) {
    stand.files.delete(OUT);
    const answer = drive(run, ctx);
    assert.equal(answer.state, "ok", `trigger ${String(ctx.trigger)} did not copy`);
    assert.ok(outBytes(), `trigger ${String(ctx.trigger)} wrote no /out file`);
  }
});

// The read is granted by the manifest itself: these tests set no
// stand.asks, so the stub takes the grants from tehas-plugin.json.
test("no feed is a failed answer with its reason, and no /out file", () => {
  const answer = drive(run, { trigger: "press" });
  assert.equal(answer.state, "failed");
  const why = (answer as { why: string }).why;
  assert.match(why, /feed is unreadable/);
  // Granted by the manifest, with nothing behind it: the stub's named case.
  assert.match(why, new RegExp(`missing: no input: ${FEED}`));
  assert.equal(outBytes(), undefined, "a failed run wrote /out anyway");
  assert.match(stand.logs.join("\n"), new RegExp(`${FEED} unreadable`));
});

test("an ungranted read fails with the grant it needs, and writes no /out", () => {
  putFeed(FIXTURE);
  stand.asks = [];
  const answer = drive(run, { trigger: "press" });
  assert.equal(answer.state, "failed");
  const why = (answer as { why: string }).why;
  assert.match(why, new RegExp(`not-granted: ${FEED} needs feed:host`));
  assert.equal(outBytes(), undefined, "an ungranted run wrote /out anyway");
});

test("an unwritable /out is a failed answer with its reason, not a crash", () => {
  putFeed(FIXTURE);
  stand.refuseWrites = "test-error: quota";
  const answer = drive(run, { trigger: "press" });
  assert.equal(answer.state, "failed");
  assert.match((answer as { why: string }).why, /output is unwritable: refused: test-error: quota/);
});

// The host fails a call with the WIT's error as the payload of what it
// throws, and its message says only to look there. The answer and the log
// carry the payload's case and text.
test("a host error's case and text reach the answer and the log", () => {
  putFeed(FIXTURE);
  stand.asks = [];
  const answer = drive(run, { trigger: "press" });
  assert.deepEqual(answer, { state: "failed", why: `the feed is unreadable: not-granted: ${FEED} needs feed:host` });
  assert.deepEqual(stand.logs, [`refresh: ${FEED} unreadable: not-granted: ${FEED} needs feed:host`]);
  stand.reset();
  putFeed(FIXTURE);
  stand.refuseWrites = "test-error: quota";
  assert.deepEqual(drive(run, { trigger: "clock" }), { state: "failed", why: "the output is unwritable: refused: test-error: quota" });
  assert.deepEqual(stand.logs, [`clock: ${OUT} unwritable: refused: test-error: quota`]);
});

test("a trigger word the driver does not know reads as unknown, and logs as the refresh", () => {
  putFeed(FIXTURE);
  assert.deepEqual(drive(run, { trigger: "banana" }), { state: "ok", bytes: FIXTURE.length });
  assert.deepEqual(stand.logs, [`${REFRESH}: copied ${FIXTURE.length} byte(s) to ${OUT}`]);
});

test("a context with no trigger copies as the refresh, and answers", () => {
  putFeed(FIXTURE);
  const answer = JSON.parse(run("{}")) as Answer;
  assert.deepEqual(answer, { state: "ok", bytes: FIXTURE.length });
  assert.deepEqual([...(outBytes() ?? [])], [...FIXTURE]);
  assert.deepEqual(stand.logs, [`${REFRESH}: copied ${FIXTURE.length} byte(s) to ${OUT}`]);
});

test("the context goes in as JSON text and the answer comes out as JSON text", () => {
  putFeed(FIXTURE);
  const raw = run('{"trigger":"press"}');
  assert.equal(typeof raw, "string");
  assert.equal(raw, JSON.stringify({ state: "ok", bytes: FIXTURE.length }));
  assert.throws(() => run("not json"), SyntaxError);
});

test("an action name or arguments in the context are never read", () => {
  putFeed(FIXTURE);
  const answer = JSON.parse(run('{"trigger":"press","action":"erase","args":{"x":1}}')) as Answer;
  assert.deepEqual(answer, { state: "ok", bytes: FIXTURE.length });
});

test("the run says what it copied, once, on the log", () => {
  putFeed(FIXTURE);
  drive(run, { trigger: "once" });
  assert.equal(stand.logs.length, 1);
  assert.equal(stand.logs[0], `refresh: copied ${FIXTURE.length} byte(s) to ${OUT}`);
});

test("a timed run copies once, however many dues it stands for, and logs as the clock's", () => {
  putFeed(FIXTURE);
  const clock = { word: "every:1m", due: "2000-01-01T00:03:00Z", local: "2000-01-01T00:03", zone: "UTC", missed: 3 };
  const answer = drive(run, { trigger: "clock", clock });
  assert.deepEqual(answer, { state: "ok", bytes: FIXTURE.length });
  assert.deepEqual([...(outBytes() ?? [])], [...FIXTURE]);
  assert.deepEqual(stand.logs, [`clock: copied ${FIXTURE.length} byte(s) to ${OUT}`]);
});

test("the answer is one shape: ok with a byte count, failed with a why", () => {
  putFeed(new TextEncoder().encode('{"host":{}}'));
  const good = drive(run, { trigger: "once" }) as Extract<Answer, { state: "ok" }>;
  assert.deepEqual(Object.keys(good).sort(), ["bytes", "state"]);
  assert.equal(typeof good.bytes, "number");
  stand.files.delete(FEED);
  const gone = drive(run, { trigger: "press" }) as Extract<Answer, { state: "failed" }>;
  assert.deepEqual(Object.keys(gone).sort(), ["state", "why"]);
  assert.equal(typeof gone.why, "string");
});
