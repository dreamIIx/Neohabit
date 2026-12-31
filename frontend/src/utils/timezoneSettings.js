/* eslint-disable import/extensions -- Also loaded directly by Node's ESM test runner. */
import { getBrowserTimezone } from './dates.js';
import { getTimezoneOffsetMinutes } from './entryTimezones.js';

const fallbackTimezones = [
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Moscow',
  'Asia/Novosibirsk',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Kathmandu',
  'Australia/Sydney',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Pacific/Kiritimati',
];

function getTimezoneChoices() {
  const supported = Intl.supportedValuesOf?.('timeZone') ?? fallbackTimezones;
  return [...new Set([...supported, ...fallbackTimezones, getBrowserTimezone()])].sort();
}

function resolveTimezoneForDate(date, settings) {
  const timestamp = new Date(date).getTime();
  const range = settings?.ranges?.find((candidate) => {
    const startsBefore = timestamp >= new Date(candidate.valid_from).getTime();
    const endsAfter = !candidate.valid_to || timestamp < new Date(candidate.valid_to).getTime();
    return startsBefore && endsAfter;
  });
  return range?.timezone ?? settings?.default_timezone ?? getBrowserTimezone();
}

function formatLocalDateTime(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(date));
  const values = {};
  parts.forEach(({ type, value }) => {
    if (type !== 'literal') values[type] = value;
  });
  return `${values.day}.${values.month}.${values.year} ${values.hour}:${values.minute}`;
}

function parseLocalDateTime(value) {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  const dottedYearFirst = value.match(/^(\d{4})\.(\d{2})\.(\d{2})[ T](\d{2}):(\d{2})$/);
  const dottedDayFirst = value.match(/^(\d{2})\.(\d{2})\.(\d{4})[ T](\d{2}):(\d{2})$/);
  const match = iso ?? dottedYearFirst ?? dottedDayFirst;
  if (!match) {
    throw new Error('Use DD.MM.YYYY HH:mm or YYYY.MM.DD HH:mm, for example 02.12.2026 05:00.');
  }

  const [year, month, day, hour, minute] = dottedDayFirst
    ? [match[3], match[2], match[1], match[4], match[5]].map(Number)
    : match.slice(1).map(Number);
  const pad = (part) => String(part).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    minute,
    canonical: `${pad(day)}.${pad(month)}.${year} ${pad(hour)}:${pad(minute)}`,
  };
}

function localDateTimeToUTC(localDateTime, timezone) {
  const { year, month, day, hour, minute, canonical } = parseLocalDateTime(localDateTime);
  const wallAsUTC = new Date(0);
  wallAsUTC.setUTCFullYear(year, month - 1, day);
  wallAsUTC.setUTCHours(hour, minute, 0, 0);

  // Check every offset around the wall time. This handles ordinary times,
  // DST transitions, non-hour offsets, and date-line changes consistently.
  const offsets = new Set(
    [-2, -1, 0, 1, 2].map((days) =>
      getTimezoneOffsetMinutes(wallAsUTC.getTime() + days * 86400000, timezone),
    ),
  );
  offsets.delete(null);

  const candidates = [...offsets]
    .map((offset) => new Date(wallAsUTC.getTime() - offset * 60000))
    .filter((candidate) => formatLocalDateTime(candidate, timezone) === canonical);

  if (candidates.length === 0) {
    throw new Error(
      `${localDateTime} does not exist in ${timezone} (invalid date or DST transition).`,
    );
  }
  if (candidates.length > 1) {
    throw new Error(`${localDateTime} is ambiguous in ${timezone} (DST transition).`);
  }
  return candidates[0].toISOString();
}

export { getTimezoneChoices, resolveTimezoneForDate, formatLocalDateTime, localDateTimeToUTC };
