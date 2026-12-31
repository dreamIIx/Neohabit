/* eslint-disable import/extensions -- Node's built-in test runner requires ESM extensions. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { addEntryTimezone, formatUTCOffset, getTimezoneOffsetMinutes } from './entryTimezones.js';

test('UTC offsets are calculated at the entry timestamp, including DST', () => {
  assert.equal(getTimezoneOffsetMinutes('2026-01-15T12:00:00Z', 'America/New_York'), -300);
  assert.equal(getTimezoneOffsetMinutes('2026-07-15T12:00:00Z', 'America/New_York'), -240);
  assert.equal(getTimezoneOffsetMinutes('2026-12-01T12:00:00Z', 'Asia/Shanghai'), 480);
  assert.equal(getTimezoneOffsetMinutes('2026-12-01T12:00:00Z', 'Asia/Novosibirsk'), 420);
});

test('offsets support zero, negative, half-hour, 45-minute, and date-line zones', () => {
  assert.equal(formatUTCOffset(0), 'UTC+00:00');
  assert.equal(formatUTCOffset(-300), 'UTC-05:00');
  assert.equal(formatUTCOffset(345), 'UTC+05:45');
  assert.equal(formatUTCOffset(840), 'UTC+14:00');
  assert.equal(formatUTCOffset(null), 'UTC?');
  assert.equal(getTimezoneOffsetMinutes('2026-01-01T00:00:00Z', 'Asia/Kathmandu'), 345);
  assert.equal(getTimezoneOffsetMinutes('2026-01-01T00:00:00Z', 'Pacific/Kiritimati'), 840);
});

test('period labels deduplicate equal zone/offset pairs but retain DST differences', () => {
  const timezones = [];
  addEntryTimezone(timezones, {
    date: '2026-01-15T12:00:00Z',
    origin_timezone: 'America/New_York',
  });
  addEntryTimezone(timezones, {
    date: '2026-01-16T12:00:00Z',
    origin_timezone: 'America/New_York',
  });
  addEntryTimezone(timezones, {
    date: '2026-07-15T12:00:00Z',
    origin_timezone: 'America/New_York',
  });

  assert.deepEqual(timezones, [
    { timezone: 'America/New_York', offsetMinutes: -300 },
    { timezone: 'America/New_York', offsetMinutes: -240 },
  ]);
});

test('missing or invalid origins have an explicit fallback', () => {
  const timezones = [];
  addEntryTimezone(timezones, { date: '2026-01-15T12:00:00Z' });
  assert.deepEqual(timezones, [{ timezone: 'Unknown', offsetMinutes: null }]);
  assert.equal(getTimezoneOffsetMinutes('2026-01-15T12:00:00Z', 'Invalid/Zone'), null);
});
