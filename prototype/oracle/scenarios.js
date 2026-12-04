// Copyright 2026 Jani Tarvainen
// SPDX-License-Identifier: Apache-2.0

// The host view's behaviour, named, with checks. Each acts as a person would
// and checks what the page shows, only through `p` (kit/types.js, Page).
// The same scenarios run on the prototype and on the built view. The
// simulator's scenarios (sim/scenarios/) cover the same ground end to end.

import { scenario } from "./kit/scenario.js";

const text = (p, id) => (p.d.getElementById(id)?.textContent || "").trim();
const rows = (p, id) => p.all("#" + id + " tr").map((tr) => [...tr.children].map((c) => c.textContent.trim()));

scenario("a live reading shows LIVE with the host's figures, processes and units", async (p, check) => {
  check("the state says LIVE", !!(await p.find("#host-state", "LIVE")));
  check("the drawing is shown", !p.d.getElementById("host").hidden);
  check("the no-reading line is hidden", p.d.getElementById("host-none").hidden);
  check("the CPUs are counted", text(p, "host-cpus") === "8 CPUs");
  check("the load has two decimals", text(p, "host-load") === "1.20 0.90 0.70");
  check("the CPU is rounded to a tenth", text(p, "host-cpu") === "18.5%");
  check("the memory is in MB", text(p, "host-mem") === "12000 of 32000 MB");
  check("the memory share is a whole percent", text(p, "host-mem-percent") === "38%");
  check("no age while live", text(p, "host-age") === "");
  const procs = rows(p, "host-rows");
  check("three processes, the one with no name left out", procs.length === 3);
  check("busiest first, with its figures", JSON.stringify(procs[0]) === JSON.stringify(["agent", "300", "40%", "7.3%", "16 min"]));
  check("a figure the host did not give reads --", procs[2]?.[2] === "--");
  const units = rows(p, "host-unit-rows");
  check("two units", units.length === 2);
  check("an unknown install state reads -", units[1]?.[1] === "-");
});

scenario("a reading older than 90 seconds shows STALE with its age", async (p, check) => {
  await p.goto("/", "stale");
  // The state reads STALE before any reading too, so wait for the age.
  check("the age is said", !!(await p.find("#host-age", "last reading 2 h ago")));
  check("the state says STALE", text(p, "host-state") === "STALE");
  check("the reading is drawn", !p.d.getElementById("host").hidden);
});

scenario("with no snapshot the page says tehas is not sampling the host", async (p, check) => {
  await p.goto("/", "no-feed");
  check("the line says so", !!(await p.find("#host-none", "No host reading: tehas is not sampling the host for this plugin.")));
  check("nothing is drawn", p.d.getElementById("host").hidden);
  check("the status line is empty", text(p, "host-status") === "");
});

scenario("the view refreshes once on its own, and Refresh answers again", async (p, check) => {
  check("the first refresh is answered", !!(await p.find("#host-status", "Refreshed: 2048 bytes.")));
  await p.press("#host-refresh", "Refresh");
  // The sample world answers the second press with another size, so only
  // the press's own answer can put it on the status line.
  check("the press is answered with its own answer", !!(await p.find("#host-status", "Refreshed: 4096 bytes.")));
});

scenario("a refresh that fails says why, and the reading stays drawn", async (p, check) => {
  await p.goto("/", "refresh-failed");
  check("the status says why", !!(await p.find("#host-status", "Refresh failed: the feed is unreadable: test-why.")));
  check("the reading stays drawn", text(p, "host-state") === "LIVE");
});
