/* eslint-disable import/extensions -- Node's built-in test runner requires ESM extensions. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { getPeriodBounds } from './habitDataPeriod.js';

const data = [
  { date: '2001-12-22T04:55:00.000Z', entry_date: '2001-12-21', value: 2 },
  { date: '2001-12-22T05:30:00.000Z', entry_date: '2001-12-22', value: 3 },
  { date: '2001-12-23T05:30:00.000Z', entry_date: '2001-12-23', value: 4 },
];

test('stable period bounds include exactly the requested calendar day', () => {
  const bounds = getPeriodBounds(data, {
    entry_date_start: '2001-12-22',
    entry_date_end: '2001-12-22',
  });

  assert.deepEqual(bounds, { first: 1, afterLast: 2 });
  assert.deepEqual(
    data.slice(bounds.first, bounds.afterLast).map((point) => point.value),
    [3],
  );
});

test('stable period bounds support multiple days without adjacent-day leakage', () => {
  const bounds = getPeriodBounds(data, {
    entry_date_start: '2001-12-21',
    entry_date_end: '2001-12-22',
  });

  assert.deepEqual(bounds, { first: 0, afterLast: 2 });
  assert.deepEqual(
    data.slice(bounds.first, bounds.afterLast).map((point) => point.value),
    [2, 3],
  );
});
