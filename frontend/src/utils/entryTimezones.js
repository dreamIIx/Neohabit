const formatterCache = new Map();
const offsetCache = new Map();
const OFFSET_CACHE_LIMIT = 10000;

function getFormatter(timezone, includeTime) {
  const key = `${timezone}|${includeTime}`;
  if (!formatterCache.has(key)) {
    let formatter;
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        ...(includeTime
          ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }
          : {}),
      });
    } catch {
      formatter = null;
    }
    formatterCache.set(key, formatter);
  }
  return formatterCache.get(key);
}

function getTimezoneOffsetMinutes(date, timezone) {
  if (!timezone || timezone === 'Unknown') return null;
  const instant = new Date(date);
  if (Number.isNaN(instant.getTime())) return null;

  const cacheKey = `${timezone}|${instant.getTime()}`;
  if (offsetCache.has(cacheKey)) return offsetCache.get(cacheKey);

  try {
    const parts = getFormatter(timezone, true).formatToParts(instant);
    const values = {};
    parts.forEach(({ type, value }) => {
      if (type !== 'literal') values[type] = Number(value);
    });

    // setUTCFullYear also handles years 0-99 without Date.UTC's 1900 offset.
    const asUTC = new Date(0);
    asUTC.setUTCFullYear(values.year, values.month - 1, values.day);
    asUTC.setUTCHours(values.hour, values.minute, values.second, 0);
    const offset = Math.round((asUTC.getTime() - instant.getTime()) / 60000);
    if (offsetCache.size >= OFFSET_CACHE_LIMIT) offsetCache.clear();
    offsetCache.set(cacheKey, offset);
    return offset;
  } catch {
    return null;
  }
}

function getDateInTimezone(date, timezone) {
  try {
    const parts = getFormatter(timezone, false).formatToParts(new Date(date));
    const values = {};
    parts.forEach(({ type, value }) => {
      if (type !== 'literal') values[type] = value;
    });
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    return undefined;
  }
}

function formatUTCOffset(offsetMinutes) {
  if (offsetMinutes === null || offsetMinutes === undefined) return 'UTC?';
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absoluteMinutes = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absoluteMinutes / 60)).padStart(2, '0');
  const minutes = String(absoluteMinutes % 60).padStart(2, '0');
  return `UTC${sign}${hours}:${minutes}`;
}

function addEntryTimezone(timezones, dataPoint) {
  const timezone = dataPoint.origin_timezone || 'Unknown';
  const offsetMinutes = getTimezoneOffsetMinutes(dataPoint.date, timezone);
  if (
    !timezones.some((entry) => entry.timezone === timezone && entry.offsetMinutes === offsetMinutes)
  ) {
    timezones.push({ timezone, offsetMinutes });
  }
}

export { getTimezoneOffsetMinutes, getDateInTimezone, formatUTCOffset, addEntryTimezone };
