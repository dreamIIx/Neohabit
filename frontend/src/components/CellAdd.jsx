import React, { useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { formatISO } from 'date-fns';
import { Form } from 'react-final-form';
import { Icon } from '@mdi/react';
import { mdiPlus } from '@mdi/js';
import { useCreateHabitDataPointMutation } from '../state/services/habitData';
import { useCreateHabitTargetMutation } from '../state/services/habitTarget';
import { useGetTimezoneSettingsQuery } from '../state/services/timezoneSettings';
import { close } from '../state/features/cellAdd/cellAddSlice';
import { parseLocalDate } from '../utils/dates';
import { resolveTimezoneForDate } from '../utils/timezoneSettings';
import { DateField, ActionsField, PeriodField } from './CellAddFields';

export default function CellAdd() {
  const dispatch = useDispatch();
  const [createHabitDataPoint] = useCreateHabitDataPointMutation();
  const [createHabitTarget] = useCreateHabitTargetMutation();
  const timezoneSettings = useGetTimezoneSettingsQuery();
  const { habitID, isTarget, isActive } = useSelector((state) => state.cellAdd);
  const closeDropdown = () => {
    dispatch(close());
    const cellAddDropdown = document.querySelector('.cell-add-dropdown');
    cellAddDropdown.style.top = '0px';
    cellAddDropdown.style.left = '0px';
  };
  useEffect(() => {
    document.addEventListener('click', closeDropdown);
    return () => {
      document.removeEventListener('click', closeDropdown);
    };
  });
  const onSubmit = (values) => {
    const entryDate = values.date;
    // Date-only forms have no wall time; midday UTC avoids assigning the
    // previous/next calendar day merely because of the browser's zone.
    const originTimezone = resolveTimezoneForDate(
      `${entryDate}T12:00:00.000Z`,
      timezoneSettings.data,
    );
    if (!values.is_target) {
      createHabitDataPoint({
        habitID,
        values: {
          value: +values.value,
          date: parseLocalDate(entryDate),
          entry_date: entryDate,
          origin_timezone: originTimezone,
          date_is_calendar_only: true,
        },
      });
    } else {
      createHabitTarget({
        habitID,
        values: {
          is_target: true,
          value: +values.value,
          period: +values.period,
          date_start: parseLocalDate(entryDate),
          entry_date: entryDate,
          origin_timezone: originTimezone,
          date_is_calendar_only: true,
        },
      });
    }
    closeDropdown();
  };

  return isTarget ? (
    <div
      className={`cell-add-dropdown target centering ${isActive ? '' : 'hidden'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <h3>Add a new target</h3>
      <CellAddTargetForm onSubmit={onSubmit} />
    </div>
  ) : (
    <div
      className={`cell-add-dropdown centering ${isActive ? '' : 'hidden'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <h3>Add completed actions</h3>
      <CellAddPointForm onSubmit={onSubmit} />
    </div>
  );
}

function CellAddPointForm({ onSubmit }) {
  return (
    <Form
      initialValues={{
        date: formatISO(new Date(), { representation: 'date' }),
        value: 1,
      }}
      onSubmit={onSubmit}
      render={({ handleSubmit, invalid, form, submitting }) => (
        <form
          onSubmit={async (e) => {
            await handleSubmit(e);
            if (!invalid) {
              form.reset();
            }
          }}
          className="habit-form"
        >
          <DateField />
          <ActionsField />
          <button className="habit-button" type="submit" disabled={submitting}>
            <Icon path={mdiPlus} className="icon small" />
          </button>
        </form>
      )}
    />
  );
}

function CellAddTargetForm({ onSubmit }) {
  return (
    <Form
      initialValues={{
        date: formatISO(new Date(), { representation: 'date' }),
        value: 1,
        period: 1,
        is_target: true,
      }}
      onSubmit={onSubmit}
      render={({ handleSubmit, invalid, form, submitting }) => (
        <form
          onSubmit={async (e) => {
            await handleSubmit(e);
            if (!invalid) {
              form.reset();
            }
          }}
          className="habit-form target"
        >
          <span>Starting from </span>
          <DateField />
          <span>, aim to do</span>
          <ActionsField />
          <span> action(s) in </span>
          <PeriodField />
          <span>day(s)</span>
          <button className="habit-button right" type="submit" disabled={submitting}>
            <Icon path={mdiPlus} className="icon small" />
          </button>
        </form>
      )}
    />
  );
}
