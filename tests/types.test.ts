// The host's types and the stub that stands for the host. types/tehas.d.ts
// is tehas's generated file, vendored unchanged: its hash is the one
// types/provenance.json records, so a hand edit fails here, and a refresh
// from tehas changes the two together. The stub's functions are typed by
// that file below, so a stub that drifts from the WIT is a type error in
// bin/test, and the stub's refusals are host errors in the WIT's shape.
//
// TODO(#3297): the stub's half goes when tehas's fakes replace sim/stub/.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, test } from "node:test";
import type * as Tehas from "tehas";
import { root } from "../sim/root.ts";
import { stand } from "../sim/stub/state.ts";
import * as stub from "../sim/stub/tehas.ts";

// The calls the driver makes, as the generated file types them. Each line
// fails to compile when the stub's function takes or gives other types.
const read: typeof Tehas.fs.read = stub.fs.read;
const write: typeof Tehas.fs.write = stub.fs.write;
const log: typeof Tehas.log.log = stub.log.log;

/** The closed set of the WIT's error cases (tehas:plugin/types, variant error). */
const CASES: readonly Tehas.types.Error["tag"][] = ["not-granted", "refused", "missing", "budget", "too-large", "timeout", "unavailable"];

beforeEach(() => stand.reset());

test("types/tehas.d.ts is tehas's generated file, unchanged", () => {
  const provenance = JSON.parse(fs.readFileSync(path.join(root, "types", "provenance.json"), "utf8")) as Record<string, string>;
  assert.equal(provenance.repo, "tehas-app/tehas-factory");
  assert.equal(provenance.file, "api/tehas.d.ts");
  assert.match(provenance.commit ?? "", /^[0-9a-f]{40}$/);
  const bytes = fs.readFileSync(path.join(root, "types", "tehas.d.ts"));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), provenance.sha256);
  assert.match(bytes.toString("utf8"), /^\/\/ The types of tehas plugins, written by `cargo xtask plugin-types/);
});

test("no hand-written host types are left in src/", () => {
  assert.equal(fs.existsSync(path.join(root, "src", "tehas.d.ts")), false);
});

/** What `body` threw, as the WIT's error: the payload's case and text. */
function hostError(body: () => unknown): Tehas.types.Error {
  try {
    body();
  } catch (e) {
    assert.ok(e instanceof Error, "the stub threw something that is not an Error");
    assert.ok("payload" in e, `the stub threw an Error with no payload: ${e.message}`);
    const payload = e.payload as Tehas.types.Error;
    assert.ok(CASES.includes(payload.tag), `${String(payload.tag)} is no case of the WIT's error`);
    assert.equal(typeof payload.val, "string");
    return payload;
  }
  return assert.fail("the stub did not throw");
}

test("the stub refuses as the host does: an Error whose payload is the WIT's error", () => {
  stand.asks = [];
  assert.deepEqual(
    hostError(() => read("/feed/host.json")),
    { tag: "not-granted", val: "/feed/host.json needs feed:host" },
  );
  stand.asks = null;
  assert.equal(hostError(() => read("/feed/host.json")).tag, "missing");
  assert.equal(hostError(() => read("/out/none.json")).tag, "missing");
  assert.equal(hostError(() => read("/out/../etc")).tag, "refused");
  assert.equal(hostError(() => read("/product/README.md")).tag, "not-granted");
  assert.equal(hostError(() => write("/state/x.json", new Uint8Array())).tag, "not-granted");
  assert.equal(hostError(() => write("/feed/host.json", new Uint8Array())).tag, "refused");
  stand.refuseWrites = "test-error: quota";
  assert.deepEqual(
    hostError(() => write("/out/host.json", new Uint8Array())),
    { tag: "refused", val: "test-error: quota" },
  );
});

test("the payload is the contract, not the message", () => {
  stand.asks = [];
  try {
    read("/feed/host.json");
    assert.fail("the stub did not throw");
  } catch (e) {
    // The message says only where to look, as the engine's does; a driver
    // that reads e.message alone loses the reason.
    assert.ok(e instanceof Error);
    assert.doesNotMatch(e.message, /feed:host/);
  }
});

test("log takes one line and keeps it", () => {
  log("test-line");
  assert.deepEqual(stand.logs, ["test-line"]);
});
