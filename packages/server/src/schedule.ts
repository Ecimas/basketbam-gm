/**
 * Game days run at fixed local times (e.g. 12:00 and 20:00 Vilnius time),
 * the same for everyone. These helpers turn "HH:MM in a time zone" into
 * real instants, including summer/winter time changes.
 */

export function parseTimes(spec: string): { h: number; m: number }[] {
  const out = spec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(\d{1,2}):(\d{2})$/.exec(s);
      if (!m) throw new Error(`bad game time "${s}" (use HH:MM)`);
      const h = Number(m[1]);
      const min = Number(m[2]);
      if (h > 23 || min > 59) throw new Error(`bad game time "${s}"`);
      return { h, m: min };
    });
  if (out.length === 0) throw new Error('no game times');
  return out.sort((a, b) => a.h - b.h || a.m - b.m);
}

/** Offset of the time zone from UTC at an instant, in ms (Vilnius summer = +3h). */
function tzOffset(at: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(at / 1000) * 1000;
}

/** The instant when the local clock in `tz` shows y-m-d h:m. */
function zonedInstant(y: number, mo: number, d: number, h: number, m: number, tz: string): number {
  const guess = Date.UTC(y, mo, d, h, m);
  let t = guess - tzOffset(guess, tz);
  t = guess - tzOffset(t, tz);
  return t;
}

function localDate(at: number, tz: string): { y: number; mo: number; d: number } {
  const local = new Date(at + tzOffset(at, tz));
  return { y: local.getUTCFullYear(), mo: local.getUTCMonth(), d: local.getUTCDate() };
}

function candidates(now: number, times: { h: number; m: number }[], tz: string, days: number[]): number[] {
  const { y, mo, d } = localDate(now, tz);
  const out: number[] = [];
  for (const off of days) for (const t of times) out.push(zonedInstant(y, mo, d + off, t.h, t.m, tz));
  return out.sort((a, b) => a - b);
}

/** First game time strictly after `now`. */
export function nextGameTime(now: number, times: { h: number; m: number }[], tz: string): number {
  return candidates(now, times, tz, [0, 1, 2]).find((t) => t > now)!;
}

/** Latest game time at or before `now`. */
export function previousGameTime(now: number, times: { h: number; m: number }[], tz: string): number {
  return candidates(now, times, tz, [-2, -1, 0]).filter((t) => t <= now).at(-1)!;
}
