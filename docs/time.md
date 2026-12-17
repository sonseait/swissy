# Time and time zones

Open **Time** under **Dev Tools**, choose a source timezone, and enter a date and time. Swissy shows six groups in order: minute, hour, day, week, month, and year. Each group shows **Start** on the first row and **End** on the second. Weeks start on Monday. An end is the last millisecond of the period, not the start of the next one.

The code icon next to each timestamp copies a quoted ISO 8601 UTC string (for example, `"2024-02-29T23:59:59.999Z"`). The hash icon copies the Unix epoch integer in milliseconds. The conversion summary still shows Unix epoch in seconds.

During a clock change, Swissy uses the earlier occurrence of a repeated local time and asks for a different time if the selected one was skipped.

## Boundary smoke check

Run from the repository root with Node.js:

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { timeInZone } from './web/src/lib/time.ts';
const zone = timeInZone('America/New_York');
const groups = zone.boundaries(zone.fromInput('2024-03-10T12:00'));
assert.deepEqual(groups.map(({ period }) => period), ['minute', 'hour', 'day', 'week', 'month', 'year']);
assert.equal(groups.find(({ period }) => period === 'day').end, Date.parse('2024-03-11T03:59:59.999Z'));
assert.equal(zone.fromInput('2024-03-10T02:30'), null);
JS
```
