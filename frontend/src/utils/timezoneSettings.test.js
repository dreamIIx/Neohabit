/* eslint-disable import/extensions -- Node's built-in test runner requires ESM extensions. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatLocalDateTime,
  localDateTimeToUTC,
  resolveTimezoneForDate,
} from './timezoneSettings.js';
import { getDateInTimezone } from './entryTimezones.js';

const settings = {
  default_timezone: 'Asia/Novosibirsk',
  ranges: [
    {
      valid_from: '2026-12-01T21:00:00.000Z',
      valid_to: '2026-12-27T21:00:00.000Z',
      timezone: 'Asia/Shanghai',
    },
  ],
};

test('range inputs use local wall time in their own timezone', () => {
  assert.equal(localDateTimeToUTC('02.12.2026 05:00', 'Asia/Shanghai'), '2026-12-01T21:00:00.000Z');
  assert.equal(localDateTimeToUTC('28.12.2026 05:00', 'Asia/Shanghai'), '2026-12-27T21:00:00.000Z');
  assert.equal(
    formatLocalDateTime('2026-12-01T21:00:00.000Z', 'Asia/Shanghai'),
    '02.12.2026 05:00',
  );
});

test('year-first dotted and legacy ISO inputs remain supported', () => {
  assert.equal(localDateTimeToUTC('2026.12.02 05:00', 'Asia/Shanghai'), '2026-12-01T21:00:00.000Z');
  assert.equal(localDateTimeToUTC('2026-12-02T05:00', 'Asia/Shanghai'), '2026-12-01T21:00:00.000Z');
});

test('occurrence matching is half-open and uses the default outside ranges', () => {
  assert.equal(resolveTimezoneForDate('2026-12-01T20:59:59Z', settings), 'Asia/Novosibirsk');
  assert.equal(resolveTimezoneForDate('2026-12-01T21:00:00Z', settings), 'Asia/Shanghai');
  assert.equal(resolveTimezoneForDate('2026-12-27T20:59:59Z', settings), 'Asia/Shanghai');
  assert.equal(resolveTimezoneForDate('2026-12-27T21:00:00Z', settings), 'Asia/Novosibirsk');
});

test('entry calendar dates are derived in the resolved range timezone', () => {
  assert.equal(getDateInTimezone('2001-12-22T04:55:00Z', 'America/New_York'), '2001-12-21');
  assert.equal(getDateInTimezone('2001-12-22T04:55:00Z', 'Asia/Shanghai'), '2001-12-22');
});

test('nonexistent and ambiguous DST wall times are rejected', () => {
  assert.throws(() => localDateTimeToUTC('2026-03-08T02:30', 'America/New_York'), /does not exist/);
  assert.throws(() => localDateTimeToUTC('2026-11-01T01:30', 'America/New_York'), /is ambiguous/);
  assert.equal(
    localDateTimeToUTC('2026-01-15T12:00', 'America/New_York'),
    '2026-01-15T17:00:00.000Z',
  );
});
