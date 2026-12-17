const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const periods = ['minute', 'hour', 'day', 'week', 'month', 'year'] as const;

export function timeInZone(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' });

  function offsetAt(instant: number): number {
    const zone = formatter.formatToParts(instant).find((part) => part.type === 'timeZoneName')!.value;
    const [hours, minutes = 0, seconds = 0] = zone.slice(4).split(':').map(Number);
    return (zone[3] === '-' ? -1 : 1) * (hours * HOUR + minutes * MINUTE + seconds * 1000);
  }

  function firstOffsetChange(before: number, after: number): number {
    const offset = offsetAt(before);
    while (after - before > 1) {
      const mid = Math.floor((before + after) / 2);
      if (offsetAt(mid) === offset) before = mid;
      else after = mid;
    }
    return after;
  }

  function resolveWallTime(wall: number) {
    // ponytail: Nearby probes assume one transition around a gap; use Temporal for denser historical transitions.
    const candidates = [-36, 0, 36]
      .map((hours) => wall - offsetAt(wall + hours * HOUR))
      .sort((a, b) => a - b);
    const exact = candidates.find((instant) => instant + offsetAt(instant) === wall);
    return {
      exact,
      firstValid: exact ?? firstOffsetChange(candidates[0], candidates[2]),
    };
  }

  function fromInput(value: string): number | null {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?$/.test(value) || value.startsWith('0000')) return null;
    const normalized = value.length === 16 ? `${value}:00` : value;
    const wall = Date.parse(`${normalized}Z`);
    if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 19) !== normalized) return null;
    return resolveWallTime(wall).exact ?? null;
  }

  function boundaries(instant: number) {
    const offset = offsetAt(instant);
    const wall = instant + offset;
    return periods.map((period) => {
      let start: number;
      let next: number;
      if (period === 'minute' || period === 'hour') {
        const size = period === 'minute' ? MINUTE : HOUR;
        start = Math.floor(wall / size) * size - offset;
        next = start + size;
        // Keep the selected occurrence of a repeated minute or hour.
        if (offsetAt(start) !== offset) start = firstOffsetChange(start, instant);
        if (offsetAt(next - 1) !== offset) next = firstOffsetChange(instant, next - 1);
      } else {
        const date = new Date(Math.floor(wall / DAY) * DAY);
        if (period === 'week') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
        if (period === 'month' || period === 'year') date.setUTCDate(1);
        if (period === 'year') date.setUTCMonth(0);
        start = resolveWallTime(date.getTime()).firstValid;
        switch (period) {
          case 'day': date.setUTCDate(date.getUTCDate() + 1); break;
          case 'week': date.setUTCDate(date.getUTCDate() + 7); break;
          case 'month': date.setUTCMonth(date.getUTCMonth() + 1); break;
          case 'year': date.setUTCFullYear(date.getUTCFullYear() + 1); break;
        }
        next = resolveWallTime(date.getTime()).firstValid;
      }
      return { period, start, end: next - 1 };
    });
  }

  return {
    fromInput,
    boundaries,
    offsetAt,
    inputValue: (instant: number) => new Date(instant + offsetAt(instant)).toISOString().slice(0, 19),
  };
}
