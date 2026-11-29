// The driver's pure core: the paths, the answer's shape, and the one
// decision a run makes (is this press the refresh?). No DOM, no network,
// no clock, no storage (AGENTS R13): the effects live in main.ts.
// The feed path is the mount proposed in tehas-factory#3372; the driver
// reads it under the feed:host grant and copies the bytes out unchanged,
// as the floating spec part 5 wants of a feed input.

/** A timed run's schedule, every field computed by core (floating spec 1.6). */
export interface Clock {
  /** The granted word: `every:1m`. */
  word: string;
  /** When the run was due, ISO 8601 in UTC. */
  due: string;
  /** The same moment as the host's wall time, `YYYY-MM-DDTHH:MM`, no offset. */
  local: string;
  /** The host's IANA zone, or `UTC`. */
  zone: string;
  /** The dues this one run stands for. */
  missed: number;
}

/** The run's context (spec v2 rev 8 part 5): why it started, for a press its action, for a timed run its schedule. */
export interface Ctx {
  /** `clock`, `press` or `once`; a later minor may add values. */
  trigger?: string;
  action?: string;
  clock?: Clock;
}

/** The host snapshot tehas writes for the plugin to read (feed:host). */
export const FEED = "/feed/host.json";
/** The snapshot's copy in the run's output, which the view draws. */
export const OUT = "/out/host.json";
/** The manifest's one action, the press that asks for the snapshot now. */
export const REFRESH = "refresh";
/** The trigger of the timed run, every:1m. */
export const CLOCK = "clock";

/** What the refresh press answers: the copy done, or why it is not. */
export type Answer = { state: "ok"; bytes: number } | { state: "failed"; why: string };

export const ok = (bytes: number): Answer => ({ state: "ok", bytes });
export const failed = (why: string): Answer => ({ state: "failed", why });

/** The press of a named action that is not this driver's, as its reason; null when the press is the refresh. */
export function unknownPress(ctx: Ctx): string | null {
  if (ctx.trigger !== "press") return null;
  return ctx.action === REFRESH ? null : `no action ${String(ctx.action)}`;
}

/** What the log calls the run: the timed run, or refresh for a press or a run by hand. */
export const source = (ctx: Ctx): string => (ctx.trigger === CLOCK ? CLOCK : REFRESH);
