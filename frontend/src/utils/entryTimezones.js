function getTimezoneOffsetMinutes(date, timezone) {
  if (!timezone || timezone === 'Unknown') return null;
  const instant = new Date(date);
  if (Number.isNaN(instant.getTime())) return null;

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(instant);
    const values = {};
    parts.forEach(({ type, value }) => {
      if (type !== 'literal') values[type] = Number(value);
    });

    // setUTCFullYear also handles years 0-99 without Date.UTC's 1900 offset.
    const asUTC = new Date(0);
    asUTC.setUTCFullYear(values.year, values.month - 1, values.day);
    asUTC.setUTCHours(values.hour, values.minute, values.second, 0);
    return Math.round((asUTC.getTime() - instant.getTime()) / 60000);
  } catch {
    return null;
  }
}

function getDateInTimezone(date, timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(date));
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
