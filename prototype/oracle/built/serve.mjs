// Copyright 2026 Jani Tarvainen
// SPDX-License-Identifier: Apache-2.0

// The fixture of the built view: serves dist/view/ under /app on a free
// port of 127.0.0.1 and says where on stderr. GET /_plan gives what the
// host says in the sample world chosen last (POST /_reset, its name in the
// body; live when it names none): the last run's output files and the
// refresh presses' answers. The snapshot is tests/fixtures/host.json, its
// time set from now, as the prototype's is, named host.json as the host
// names a run's output file to a view: by its name below the out folder.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const VIEW = path.join(ROOT, "dist", "view");
const SNAPSHOT = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "host.json"), "utf8"));
const OUT = "host.json";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

// Each sample world: how old the snapshot is (none: no snapshot at all),
// and what each refresh press answers in turn, the last one again after.
// The prototype names the same four.
const SAMPLES = {
  live: { ageMs: 4000, answers: [{ state: "ok", bytes: 2048 }, { state: "ok", bytes: 4096 }] },
  stale: { ageMs: 2 * 3600 * 1000, answers: [{ state: "ok", bytes: 2048 }] },
  "no-feed": { ageMs: null, answers: [{ state: "failed", why: "the feed is unreadable: no input" }] },
  "refresh-failed": { ageMs: 4000, answers: [{ state: "failed", why: "the feed is unreadable: test-why" }] },
};
let sample = SAMPLES.live;

function plan() {
  if (sample.ageMs == null) return { files: {}, answers: sample.answers };
  const snapshot = { ...SNAPSHOT, generatedAt: new Date(Date.now() - sample.ageMs).toISOString() };
  return { files: { [OUT]: JSON.stringify(snapshot) }, answers: sample.answers };
}

const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (req.method === "POST" && pathname === "/_reset") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const name = body.trim() || "live";
      if (!Object.hasOwn(SAMPLES, name)) return res.writeHead(400).end("no sample " + name);
      sample = SAMPLES[name];
      res.writeHead(204).end();
    });
    return;
  }
  if (req.method !== "GET") return res.writeHead(405).end();
  if (pathname === "/_plan") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(plan()));
  }
  if (pathname !== "/app" && !pathname.startsWith("/app/")) return res.writeHead(404).end();
  const name = pathname.slice("/app/".length);
  const file = /^[a-z.]+\.(html|js|css)$/.test(name) && fs.existsSync(path.join(VIEW, name)) ? name : "index.html";
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] + "; charset=utf-8" });
  res.end(fs.readFileSync(path.join(VIEW, file)));
});

server.listen(0, "127.0.0.1", () => {
  console.error("the fixture serves http://127.0.0.1:" + server.address().port + "/app/");
});
