/* eslint-disable import/extensions -- Also loaded directly by Node's ESM test runner. */
import { findFirstIndexBsearch } from './binarySearch.js';
import { areAscending, getHabitDataDate, getISODate } from './dates.js';

function getPeriodBounds(data, values) {
  if (values.entry_date_start && values.entry_date_end) {
    const getKey = (dataPoint) => getISODate(getHabitDataDate(dataPoint));
    return {
      first: data.findIndex((dataPoint) => getKey(dataPoint) >= values.entry_date_start),
      afterLast: data.findIndex((dataPoint) => getKey(dataPoint) > values.entry_date_end),
    };
  }

  return {
    first: findFirstIndexBsearch(data, (dataPoint) =>
      areAscending(values.period_start, dataPoint.date),
    ),
    afterLast: findFirstIndexBsearch(data, (dataPoint) =>
      areAscending(values.period_end, dataPoint.date),
    ),
  };
}

export { getPeriodBounds };
