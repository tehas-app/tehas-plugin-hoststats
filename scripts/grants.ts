// The grammar of the grant words that carry a value the floating spec
// fixes: `every:` and `clock:` (part 1.6) and `live:` (part 5.5). The one
// owner: bin/validate checks a manifest's asks with it, and the stub's clock
// runs and live inputs read it. Pure: no file, no clock.

/** A word refused, and what to write instead. */
export interface Refusal {
  what: string;
  fix: string;
}

/** A problem in asks: at an index, or of the list as a whole (null). */
export interface GrantProblem extends Refusal {
  at: number | null;
}

/** The live names (part 5.5): a closed list a later minor may add to. */
export const LIVE_NAMES: readonly string[] = ["status", "running", "analytics", "plugins"];
/** The most live: words a plugin asks. */
export const LIVE_MAX = 4;
/** The most reads of one live name in one run; the next is refused. */
export const LIVE_READS = 10;

/** The days of a clock: word, in the order a forward range runs. */
export const DAYS: readonly string[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const CLOCK_WORDS = 4;
const TIMES_A_DAY = 24;
const MAX_MINUTES = 720 * 60;
/** The floor of every: for a plugin with any model grant. */
const MODEL_FLOOR_MINUTES = 60;

const SPEC_16 = "(floating spec 1.6)";

/** An every: word's period in minutes, or why it is refused. */
export function parseEvery(word: string): { minutes: number } | Refusal {
  const q = JSON.stringify(word);
  const bare = /^every:([1-9][0-9]*)$/.exec(word);
  if (bare) return { what: `${q} has no unit`, fix: `write "every:${bare[1]}h", or "every:${bare[1]}m" for minutes` };
  const m = /^every:([0-9]+)([mh])$/.exec(word);
  if (!m) return { what: `${q} is no every:<n>m or every:<n>h`, fix: `write the period in whole minutes or hours, from every:1m to every:720h ${SPEC_16}` };
  const n = Number(m[1]);
  const minutes = m[2] === "h" ? n * 60 : n;
  if (minutes < 1 || minutes > MAX_MINUTES) return { what: `${q} is outside 1m to 720h`, fix: `ask a period from every:1m to every:720h ${SPEC_16}` };
  const one = minutes % 60 === 0 ? `every:${minutes / 60}h` : `every:${minutes}m`;
  if (word !== one) return { what: `${q} is not the period's one spelling`, fix: `write "${one}", in its largest whole unit with no leading zero` };
  return { minutes };
}

/** A clock: word's days (indexes into DAYS) and times, or why it is refused. */
export function parseClock(word: string): { days: number[]; times: string[] } | Refusal {
  const q = JSON.stringify(word);
  const m = /^clock:([^@]*)@(.*)$/.exec(word);
  if (!m) return { what: `${q} is no clock:<days>@<times>`, fix: `write it as clock:mon-fri@06:00 ${SPEC_16}` };
  const [, dayList = "", timeList = ""] = m;
  const daysFix = `write daily alone, or days from mon to sun and forward ranges of them, as mon-fri ${SPEC_16}`;
  const days = new Set<number>();
  if (dayList === "daily") for (let i = 0; i < DAYS.length; i++) days.add(i);
  else
    for (const item of dayList.split(",")) {
      const r = /^([a-z]+)(?:-([a-z]+))?$/.exec(item);
      const from = DAYS.indexOf(r?.[1] ?? "");
      const to = r?.[2] === undefined ? from : DAYS.indexOf(r[2]);
      if (from < 0 || to < 0) return { what: `${q}: "${item}" is no day`, fix: daysFix };
      if (r?.[2] !== undefined && to <= from) return { what: `${q}: "${item}" is no forward range`, fix: daysFix };
      for (let i = from; i <= to; i++) days.add(i);
    }
  const times = timeList.split(",");
  for (const t of times)
    if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t))
      return { what: `${q}: "${t}" is no 24-hour time`, fix: `write each time as HH:MM, from 00:00 to 23:59 ${SPEC_16}` };
  return { days: [...days].sort((a, b) => a - b), times };
}

const refused = (v: object): v is Refusal => "what" in v;

/** The problems of every:, clock: and live: in a manifest's asks. */
export function grantProblems(asks: readonly string[]): GrantProblem[] {
  const out: GrantProblem[] = [];
  const model = asks.some((a) => /^model(:|$)/.test(a));
  const clocks: { days: number[]; times: string[] }[] = [];
  asks.forEach((a, at) => {
    if (a.startsWith("every:")) {
      const p = parseEvery(a);
      if (refused(p)) out.push({ at, ...p });
      else if (model && p.minutes < MODEL_FLOOR_MINUTES)
        out.push({ at, what: `${JSON.stringify(a)} is under the 1h floor of a plugin with a model grant`, fix: "ask every:1h or longer" });
    } else if (a.startsWith("clock:")) {
      const p = parseClock(a);
      if (refused(p)) out.push({ at, ...p });
      else clocks.push(p);
    } else if (a.startsWith("live:") && !LIVE_NAMES.includes(a.slice(5))) {
      out.push({
        at,
        what: `${JSON.stringify(a)} is no live name`,
        fix: `ask one of ${LIVE_NAMES.map((n) => `live:${n}`).join(", ")} (floating spec 5.5)`,
      });
    }
  });
  const count = (prefix: string) => asks.filter((a) => a.startsWith(prefix)).length;
  const every = count("every:");
  const clock = count("clock:");
  if (every > 0 && clock > 0) out.push({ at: null, what: "holds both every: and clock:", fix: "keep one of them, since a plugin has one schedule kind" });
  if (every > 1) out.push({ at: null, what: `holds ${every} every: words`, fix: "keep one, the shortest period the plugin wants" });
  if (clock > CLOCK_WORDS)
    out.push({ at: null, what: `holds ${clock} clock: words`, fix: `a plugin holds at most ${CLOCK_WORDS}, so put the times in fewer words` });
  // A time two words share on one day runs once, so it counts once.
  for (let day = 0; day < DAYS.length; day++) {
    const times = new Set(clocks.filter((c) => c.days.includes(day)).flatMap((c) => c.times));
    if (times.size > TIMES_A_DAY) {
      out.push({ at: null, what: `has ${times.size} times on ${DAYS[day]}`, fix: `a plugin holds at most ${TIMES_A_DAY} times a day, so ask fewer` });
      break;
    }
  }
  const live = count("live:");
  if (live > LIVE_MAX) out.push({ at: null, what: `holds ${live} live: words`, fix: `a plugin asks at most ${LIVE_MAX}` });
  return out;
}
