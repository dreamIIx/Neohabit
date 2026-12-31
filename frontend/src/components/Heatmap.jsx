import React from 'react';
import {
  differenceInDays,
  addDays,
  startOfDay,
  endOfDay,
  startOfWeek,
  min,
  max,
  subMilliseconds,
  addMilliseconds,
} from 'date-fns';
import { CellPeriod } from './HeatmapCells';
import { addEntryTimezone } from '../utils/entryTimezones';
import {
  areAscending,
  getHabitDataDate,
  getHabitTargetDate,
  minValidDate,
  maxValidDate,
} from '../utils/dates';

function getWindowDateStart(dateStart, firstTarget) {
  if (firstTarget) {
    const diffInCycles = Math.floor(
      differenceInDays(dateStart, getHabitTargetDate(firstTarget)) / firstTarget.period,
    );
    return addDays(getHabitTargetDate(firstTarget), diffInCycles * firstTarget.period);
  }
  return undefined;
}

function getWindowDateEnd(dateEnd, lastTarget) {
  if (lastTarget) {
    const diffInCycles = Math.ceil(
      differenceInDays(dateEnd, getHabitTargetDate(lastTarget)) / lastTarget.period,
    );
    return endOfDay(addDays(getHabitTargetDate(lastTarget), diffInCycles * lastTarget.period + 1));
  }
  return undefined;
}

function Heatmap({
  dateStart,
  // FIX: I'm sending dateEnd as start of the last day in the useDatePeriod,
  //      which kind of messes with my mind
  // TODO: Maybe remake CellPeriods to have [ ) type constaints, I'm tired of subtracting a millisecond each time
  dateEnd,
  habit,
  vertical = false,
  is2D = false,
  overridenElimination = undefined,
  overridenNumeric = undefined,
  overridenMonochromatic = undefined,
  mobile = false,
}) {
  const elimination = overridenElimination ?? habit?.more_is_bad;
  const numeric = overridenNumeric ?? habit?.is_numeric;
  const monochromatic = overridenMonochromatic ?? habit?.is_monochromatic;

  const data = habit?.data ?? [];
  const targets = habit?.targets ?? [];

  const fti = targets.findLastIndex((t) => areAscending(getHabitTargetDate(t), dateStart));
  const lti = targets.findLastIndex((t) => areAscending(getHabitTargetDate(t), dateEnd));
  const firstTarget = targets[fti];
  const lastTarget = targets[lti];

  const windowDateStart = getWindowDateStart(dateStart, firstTarget);
  const windowDateEnd = getWindowDateEnd(dateEnd, lastTarget);

  const habitCreatedAt = startOfDay(new Date(habit.created_at));
  const habitStartDate = minValidDate(
    habitCreatedAt,
    windowDateStart,
    targets.length > 0 && getHabitTargetDate(targets[0]),
    data.length > 0 && getHabitDataDate(data[0]),
  );
  const daysToHabitStart = differenceInDays(habitStartDate, dateStart);

  // Calculate buckets
  const firstDummyBucket =
    daysToHabitStart > 0
      ? {
          dateStart: is2D ? startOfWeek(dateStart) : dateStart,
          dateEnd: subMilliseconds(minValidDate(startOfDay(habitStartDate), endOfDay(dateEnd)), 1),
          value: 0,
          dummy: true,
        }
      : [];

  const firstVerticalDummyBucket =
    is2D && firstDummyBucket.length === 0
      ? {
          dateStart: startOfWeek(dateStart),
          dateEnd: subMilliseconds(dateStart, 1),
          value: 0,
          dummy: true,
        }
      : [];

  const lastBucket = !lastTarget
    ? {
        dateStart: maxValidDate(dateStart, startOfDay(habitStartDate)),
        dateEnd: minValidDate(dateEnd, windowDateEnd),
        value: 0,
      }
    : [];

  const firstTargetDateStart = targets.length > 0 ? getHabitTargetDate(targets[0]) : new Date(NaN);
  const bucketBeforeTargetBucket = areAscending(dateStart, firstTargetDateStart, dateEnd)
    ? {
        dateStart: max([startOfDay(habitStartDate), dateStart]),
        dateEnd: subMilliseconds(firstTargetDateStart, 1),
        value: 0,
      }
    : [];

  const targetBuckets = targets.slice(Math.max(fti, 0), lti + 1).flatMap((t, i, ts) => {
    const bucketsDateStart = maxValidDate(getHabitTargetDate(t), startOfDay(windowDateStart));
    const nextTarget = i + 1 < lti + 1 ? ts[i + 1] : undefined;
    const nextTargetDateStart = nextTarget ? getHabitTargetDate(nextTarget) : new Date(NaN);
    const bucketsDateEnd = minValidDate(
      endOfDay(new Date(t.date_end)),
      nextTargetDateStart,
      maxValidDate(windowDateEnd, dateStart),
    );

    const daysUntilEnd = differenceInDays(addMilliseconds(bucketsDateEnd, 1), bucketsDateStart);
    let diffInCycles = Math.floor(daysUntilEnd / t.period);
    const hasFractionedCycle = daysUntilEnd % t.period;
    diffInCycles += !!hasFractionedCycle;

    return diffInCycles > 0
      ? Array.from(new Array(diffInCycles)).map((_, j) => ({
          targetIndex: i + Math.max(fti, 0),
          dateStart: addDays(bucketsDateStart, t.period * j),
          dateEnd: subMilliseconds(
            minValidDate(addDays(bucketsDateStart, t.period * (j + 1)), nextTargetDateStart),
            1,
          ),
        }))
      : [];
  });

  const buckets = [
    firstDummyBucket,
    firstVerticalDummyBucket,
    bucketBeforeTargetBucket,
    targetBuckets,
    lastBucket,
  ].flatMap((b) => b);

  const firstDataIndex = data.findIndex((d) =>
    areAscending(windowDateStart || dateStart, getHabitDataDate(d)),
  );
  let j = firstDataIndex === -1 ? data.length : firstDataIndex;

  const hasNextDataPoint = (bucket) =>
    j < data.length
      ? areAscending(bucket.dateStart, getHabitDataDate(data[j]), bucket.dateEnd)
      : undefined;

  // Populating buckets with data and turning them into cells
  let maxValue = 0;
  const Cells = buckets.map((b, i) => {
    // Case 1. Handle <target cells> that already have a determined dateStart, dateEnd and targetValue
    if (typeof b.targetIndex === 'number') {
      // TODO: Handling of sequences
      let value = 0;
      const timezones = [];
      while (hasNextDataPoint(b)) {
        value += data[j].value;
        addEntryTimezone(timezones, data[j]);
        j += 1;
      }
      maxValue = Math.max(maxValue, value);
      return (
        <CellPeriod
          key={i}
          dummy={!!targets[b.targetIndex]?.isArchiving}
          habitID={habit.id}
          targetIndex={b.targetIndex}
          targetStart={b.dateStart}
          targetEnd={b.dateEnd}
          dateStart={startOfDay(max([b.dateStart, dateStart]))}
          dateEnd={endOfDay(min([b.dateEnd, dateEnd]))}
          value={value}
          timezones={[...timezones]}
          targetValue={targets[b.targetIndex].value}
          basePeriod={24}
          vertical={vertical}
          elimination={elimination}
          numeric={numeric}
          monochromatic={monochromatic}
          is2D={is2D}
          mobile={mobile}
        />
      );
    }

    // Case 2. Handle <bucketed cells>
    let cell = {
      dateStart: !b.dummy && !is2D ? max([b.dateStart, dateStart]) : b.dateStart,
      value: 0,
      dummy: b.dummy,
      timezones: [],
    };
    const cells = [];

    let date;
    let bucketHasDataPoints = false;
    while (hasNextDataPoint(b)) {
      date = getHabitDataDate(data[j]);

      // Handle the [previous period], up to the # data point:  [----]# or [#----]# or [#]#
      if (differenceInDays(date, cell.dateStart) >= 1) {
        // Handle {data cell}:   [{#}----]# or [{#}]#
        if (cell.value) {
          cell.dateEnd = endOfDay(cell.dateStart);
          cells.push(cell);
          cell = { dateStart: addDays(cell.dateStart, 1), value: 0, timezones: [] };
        }

        // Handle {empty period}:  [#{----}]# or [{----}]#
        if (differenceInDays(date, cell.dateStart) >= 1) {
          cell.dateEnd = subMilliseconds(date, 1);
          cells.push(cell);
          cell = { dateStart: date, value: 0, timezones: [] };
        }
      }

      cell.value += data[j].value;
      addEntryTimezone(cell.timezones, data[j]);
      cell.dateEnd = endOfDay(date);
      maxValue = Math.max(maxValue, cell.value);
      j += 1;
      bucketHasDataPoints = true;
    }

    if (bucketHasDataPoints) {
      // Handle the last data point # and the ---- empty period after (if it exists):  [#] and [#----]
      cells.push(cell);
      cell = {
        dateStart: addDays(date, 1),
        dateEnd: b.dateEnd,
        value: 0,
        timezones: [],
      };
      if (areAscending(cell.dateStart, cell.dateEnd)) {
        cells.push(cell);
      }
    } else {
      // Handle only the empty period:  [----]
      cell.dateEnd = b.dateEnd;
      cells.push(cell);
    }

    return (
      <React.Fragment key={i}>
        {cells.map((c, k) => (
          <CellPeriod
            key={`${i}-${k}`}
            dummy={c.dummy}
            habitID={habit.id}
            dateStart={startOfDay(c.dateStart)}
            dateEnd={endOfDay(c.dateEnd)}
            value={c.value}
            timezones={[...c.timezones]}
            basePeriod={24}
            vertical={vertical}
            elimination={elimination}
            numeric={numeric}
            monochromatic={monochromatic}
            is2D={is2D}
            mobile={mobile}
          />
        ))}
      </React.Fragment>
    );
  });

  return (
    <div
      className={`overview-habit-cells ${is2D ? 'weekly' : ''}`}
      style={{ '--max-value': maxValue }}
    >
      {Cells}
    </div>
  );
}

export default React.memo(Heatmap);
