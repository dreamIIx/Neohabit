/* eslint-disable import/extensions -- Node's built-in test runner requires ESM extensions. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareHabitDataPoints,
  getHabitDataDate,
  getHabitTargetDate,
  getISODate,
  parseLocalDate,
} from './dates.js';

test('entry_date remains on the same calendar day in every browser timezone', () => {
  const point = {
    date: '2001-12-22T04:55:00.000Z',
    entry_date: '2001-12-21',
    origin_timezone: 'America/New_York',
  };

  assert.equal(getISODate(getHabitDataDate(point)), '2001-12-21');
});

test('target entry_date remains on the same calendar day in every browser timezone', () => {
  const target = {
    date_start: '2001-12-22T04:55:00.000Z',
    entry_date: '2001-12-21',
  };

  assert.equal(getISODate(getHabitTargetDate(target)), '2001-12-21');
});

test('date-only values are parsed as local calendar dates, not UTC instants', () => {
  assert.equal(getISODate(parseLocalDate('2001-12-21')), '2001-12-21');
});

test('stable calendar order takes precedence over absolute timestamp order', () => {
  const laterLocalDay = {
    date: '2001-12-21T15:00:00.000Z',
    entry_date: '2001-12-22',
  };
  const earlierLocalDay = {
    date: '2001-12-22T04:55:00.000Z',
    entry_date: '2001-12-21',
  };

  assert.ok(compareHabitDataPoints(laterLocalDay, earlierLocalDay) > 0);
  assert.ok(compareHabitDataPoints(earlierLocalDay, laterLocalDay) < 0);
});
