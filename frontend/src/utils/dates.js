import {
  compareAsc,
  compareDesc,
  formatISO,
  isValid,
  max,
  min,
  parseISO,
  startOfDay,
} from 'date-fns';

function formatDate(date) {
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    // The below are needed only for dev stage, I'm thinking of hiding
    // the time and whatnot if the period starts exactly at 0:00.
    // And it's also kinda sucky to use US locale. With all those AMs
    // ans PMs it gets pretty ambiguous quickly.
    weekday: 'short',
  });
}

function getISODate(date) {
  return formatISO(date, { representation: 'date' });
}

function parseLocalDate(date) {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return parseISO(date);
  }
  return new Date(date);
}

function getBrowserTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

// Kept for compatibility with existing imports. Date-only URL values must not
// be converted through UTC because that changes their calendar day.
function getUTCOffsettedDate(date = new Date()) {
  return getISODate(date);
}

function getHabitDataDate(dataPoint) {
  if (dataPoint?.entry_date) {
    return parseISO(dataPoint.entry_date);
  }
  return startOfDay(new Date(dataPoint?.date));
}

function getHabitTargetDate(target) {
  if (target?.entry_date) {
    return parseISO(target.entry_date);
  }
  return startOfDay(new Date(target?.date_start));
}

function compareHabitDataPoints(a, b) {
  const dayComparison = compareAsc(getHabitDataDate(a), getHabitDataDate(b));
  if (dayComparison !== 0) return dayComparison;
  return compareAsc(new Date(a.date), new Date(b.date));
}

function compareHabitTargets(a, b) {
  const dayComparison = compareAsc(getHabitTargetDate(a), getHabitTargetDate(b));
  if (dayComparison !== 0) return dayComparison;
  return compareAsc(new Date(a.date_start), new Date(b.date_start));
}

function areAscending(...dates) {
  return dates.reduce(
    (ascending, date, i) => ascending && (i === 0 || compareDesc(dates[i - 1], date) >= 0),
    true,
  );
}

function minValidDate(...dates) {
  return min(dates.filter((d) => isValid(d)));
}

function maxValidDate(...dates) {
  return max(dates.filter((d) => isValid(d)));
}

export {
  formatDate,
  getISODate,
  parseLocalDate,
  getBrowserTimezone,
  getUTCOffsettedDate,
  getHabitDataDate,
  getHabitTargetDate,
  compareHabitDataPoints,
  compareHabitTargets,
  areAscending,
  minValidDate,
  maxValidDate,
};
