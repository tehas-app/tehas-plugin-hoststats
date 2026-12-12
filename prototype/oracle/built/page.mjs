// Copyright 2026 Jani Tarvainen
// SPDX-License-Identifier: Apache-2.0

// The built view as the oracle runs it: dist/view/host.js, imported as
// served, in the page the fixture serves (dist/view/index.html). Page.start
// plays the host element around it, as sim/gate.ts does in a browser: on
// the load it hands the view one port, answers `ready` with a `context`
// message, then the last run's output, and each press of refresh with the plan's next answer, each with
// the next single-use nonce; a press of any other action is refused by name.
// What the host says is the fixture's sample world (serve.mjs, /_plan).

import { register } from "node:module";

const KIT_MAPPED = Symbol.for("hoststats.oracle.kit-map");
if (!process[KIT_MAPPED]) {
  register("./kit-map.mjs", import.meta.url);
  process[KIT_MAPPED] = true;
}
// The view's entry defines its element on this page's window while the
// oracle imports this module, before the next page sets its own globals.
await import("../../../dist/view/host.js");

let nonces = 0;
const nonce = () => "test-nonce-" + ++nonces;

export const Page = {
  /** @param {{ window: any, document: any, fetch: typeof fetch }} o */
  start({ window, fetch }) {
    const { port1: host, port2: view } = new MessageChannel();
    let issued = "";
    let presses = 0;
    const send = (m) => host.postMessage({ v: 1, ...m });
    const started = fetch("/_plan").then((r) => r.json()).then((plan) => {
      host.onmessage = (m) => {
        const d = m.data;
        if (d?.type === "ready") {
          issued = nonce();
          send({ type: "context", part: "hoststats", view: "host", theme: "light", locale: "en", protocol: 1, framed: "1.4.0" });
          send({ type: "output", run: { id: "test-run-1", at: "2000-01-01T00:00:00.000Z" }, files: plan.files, next: issued });
        } else if (d?.type === "press" && d.nonce === issued) {
          issued = nonce();
          if (d.action !== "refresh") {
            send({ type: "answer", nonce: d.nonce, error: { code: "no-action", text: "no action " + String(d.action) }, next: issued });
            return;
          }
          const result = plan.answers[Math.min(presses++, plan.answers.length - 1)];
          send({ type: "answer", nonce: d.nonce, result, next: issued });
        }
      };
      const e = new window.Event("message");
      Object.defineProperties(e, {
        data: { value: { type: "port", v: 1 } },
        source: { value: window.parent },
        ports: { value: [view] },
      });
      window.dispatchEvent(e);
    });
    return {
      started,
      stop() {
        host.close();
        view.close();
      },
    };
  },
};
