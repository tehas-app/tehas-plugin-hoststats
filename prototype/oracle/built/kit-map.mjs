// Copyright 2026 Jani Tarvainen
// SPDX-License-Identifier: Apache-2.0

// Module hooks for the built view in Node: the names the view imports from
// the kit (solid-js, @solidjs/web) resolve to the browser builds of the
// Solid release the repository pins, as the host's import map maps them to
// its kit (sim/gate.ts holds the same map for the simulator). Node alone
// would pick Solid's server build.

const MODULES = new URL("../../../node_modules/", import.meta.url);
const KIT = {
  "solid-js": "solid-js/dist/solid.js",
  "solid-js/internal": "solid-js/dist/internal.js",
  "@solidjs/web": "@solidjs/web/dist/web.js",
  "@solidjs/signals": "@solidjs/signals/dist/prod/index.js",
};

export async function resolve(specifier, context, next) {
  if (Object.hasOwn(KIT, specifier)) return { url: new URL(KIT[specifier], MODULES).href, shortCircuit: true, format: "module" };
  return next(specifier, context);
}
