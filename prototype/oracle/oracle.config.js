// Copyright 2026 Jani Tarvainen
// SPDX-License-Identifier: Apache-2.0

// The oracle's settings for the host view (coding standard v3 R15). Paths
// are relative to this file.

export default {
  // The prototype, served without a build, and the scenarios run on it.
  prototype: "../index.html",
  scenarios: "./scenarios.js",
  // How the prototype's address names a sample world (`p.goto(route, name)`).
  sample: (name) => "?sample=" + encodeURIComponent(name),
  built: {
    // The built view's address under the fixture's.
    base: "/app",
    // Serves dist/view/ on a free port; the first group of `ready` is the
    // address it serves at.
    fixture: {
      command: "node",
      args: ["./built/serve.mjs"],
      ready: /the fixture serves (http:\/\/[^/\s]+)\//,
    },
    // The sample world: live unless a scenario names another.
    reset: { path: "/_reset", body: (sample) => sample || "live" },
    // The view's module with the host element played around it.
    page: {
      module: "./built/page.mjs",
      export: "Page",
      start: (Page, o) => Page.start(o),
    },
    // The view opens no stream: it talks only on the port the host gives it.
    live: () => false,
  },
};
