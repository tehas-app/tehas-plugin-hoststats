// How the stub host runs the driver: the context goes in as JSON text and the
// answer comes back as JSON text, as the world's driver export has it, and
// the run's files go to the view under their names below the out folder.
import type { Answer, Ctx } from "#dist/driver/host.js";

const OUT_DIR = "/out/";

/** Runs the driver once on `ctx`, and gives the answer it returned. */
export function drive(run: (raw: string) => string, ctx: Ctx): Answer {
  return JSON.parse(run(JSON.stringify(ctx))) as Answer;
}

/** A file the driver wrote, by its name under the out folder; null for a path outside it. */
export function outName(path: string): string | null {
  return path.startsWith(OUT_DIR) ? path.slice(OUT_DIR.length) : null;
}
