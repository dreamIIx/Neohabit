import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '@mdi/react';
import { mdiDelete, mdiPlus } from '@mdi/js';
import {
  useGetTimezoneSettingsQuery,
  usePreviewTimezoneSettingsMutation,
  useUpdateTimezoneSettingsMutation,
} from '../state/services/timezoneSettings';
import {
  formatLocalDateTime,
  getTimezoneChoices,
  localDateTimeToUTC,
} from '../utils/timezoneSettings';

function toDraft(data) {
  return {
    default_timezone: data?.default_timezone ?? 'UTC',
    ranges: (data?.ranges ?? []).map((range) => ({
      id: range.id,
      timezone: range.timezone,
      valid_from_local: formatLocalDateTime(range.valid_from, range.timezone),
      valid_to_local: range.valid_to ? formatLocalDateTime(range.valid_to, range.timezone) : '',
    })),
  };
}

function getErrorMessage(error) {
  return (
    error?.data?.error ??
    error?.data?.message ??
    error?.error ??
    error?.message ??
    'Unable to save timezone settings.'
  );
}

export default function TimezoneSettings() {
  const query = useGetTimezoneSettingsQuery();
  const [preview] = usePreviewTimezoneSettingsMutation();
  const [update] = useUpdateTimezoneSettingsMutation();
  const [draft, setDraft] = useState();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const timezoneChoices = useMemo(() => getTimezoneChoices(), []);

  useEffect(() => {
    if (query.data) {
      setDraft(toDraft(query.data));
    }
  }, [query.data]);

  const changeDefault = (value) => {
    setDraft((current) => ({ ...current, default_timezone: value }));
    setDirty(true);
    setStatus('');
  };

  const changeRange = (index, field, value) => {
    setDraft((current) => ({
      ...current,
      ranges: current.ranges.map((range, i) =>
        i === index ? { ...range, [field]: value } : range,
      ),
    }));
    setDirty(true);
    setStatus('');
  };

  const addRange = () => {
    setDraft((current) => ({
      ...current,
      ranges: [
        ...current.ranges,
        {
          timezone: current.default_timezone || 'UTC',
          valid_from_local: '',
          valid_to_local: '',
        },
      ],
    }));
    setDirty(true);
    setStatus('');
  };

  const removeRange = (index) => {
    setDraft((current) => ({
      ...current,
      ranges: current.ranges.filter((_, i) => i !== index),
    }));
    setDirty(true);
    setStatus('');
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const values = {
        default_timezone: draft.default_timezone.trim(),
        ranges: draft.ranges.map((range) => {
          if (!range.valid_from_local) {
            throw new Error('Every range needs a start date and time.');
          }
          return {
            ...(range.id ? { id: range.id } : {}),
            timezone: range.timezone.trim(),
            valid_from: localDateTimeToUTC(range.valid_from_local, range.timezone.trim()),
            valid_to: range.valid_to_local
              ? localDateTimeToUTC(range.valid_to_local, range.timezone.trim())
              : null,
          };
        }),
      };
      const previewResult = await preview(values).unwrap();
      const affected = previewResult.affected_entries;
      if (
        affected > 0 &&
        // eslint-disable-next-line no-alert -- Explicit confirmation protects existing entries.
        !window.confirm(
          `Apply these settings and recalculate ${affected} existing ${
            affected === 1 ? 'entry' : 'entries'
          }?`,
        )
      ) {
        return;
      }
      const result = await update(values).unwrap();
      setDirty(false);
      setStatus(
        `Timezone settings saved. Recalculated ${result.affected_entries} ${
          result.affected_entries === 1 ? 'entry' : 'entries'
        }.`,
      );
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setBusy(false);
    }
  };

  if (!draft) return <p>Loading timezone settings…</p>;

  return (
    <form className="timezone-settings" onSubmit={save}>
      <p className="timezone-settings-description">
        Entries inherit the timezone matching their occurrence time. Range starts are inclusive;
        ends are exclusive. Calendar-only entries retain their selected day during recalculation.
        Enter times as <strong>DD.MM.YYYY HH:mm</strong> (for example{' '}
        <strong>02.12.2026 05:00</strong>). You can also use YYYY.MM.DD HH:mm; no UTC conversion is
        needed.
      </p>
      <label className="timezone-settings-default">
        <span>Default timezone</span>
        <input
          type="text"
          list="timezone-catalog"
          value={draft.default_timezone}
          onChange={(event) => changeDefault(event.target.value)}
          required
        />
      </label>
      <datalist id="timezone-catalog">
        {timezoneChoices.map((timezone) => (
          <option key={timezone} value={timezone} />
        ))}
      </datalist>

      {draft.ranges.map((range, index) => (
        <fieldset className="timezone-range" key={range.id ?? `new-${index}`}>
          <legend>Range {index + 1}</legend>
          <label>
            <span>Timezone</span>
            <input
              type="text"
              list="timezone-catalog"
              value={range.timezone}
              onChange={(event) => changeRange(index, 'timezone', event.target.value)}
              required
            />
          </label>
          <label>
            <span>Starts at — DD.MM.YYYY HH:mm</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="02.12.2026 05:00"
              value={range.valid_from_local}
              onChange={(event) => changeRange(index, 'valid_from_local', event.target.value)}
              required
            />
          </label>
          <label>
            <span>Ends before — DD.MM.YYYY HH:mm (empty = open-ended)</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="28.12.2026 05:00"
              value={range.valid_to_local}
              onChange={(event) => changeRange(index, 'valid_to_local', event.target.value)}
            />
          </label>
          <button
            className="button-default muted timezone-range-delete"
            type="button"
            title="Remove this range"
            onClick={() => removeRange(index)}
          >
            <Icon path={mdiDelete} className="icon small" />
            <span>Remove</span>
          </button>
        </fieldset>
      ))}

      <div className="timezone-settings-actions">
        <button className="button-default muted" type="button" onClick={addRange}>
          <Icon path={mdiPlus} className="icon small" />
          Add range
        </button>
        <button
          className="button-default muted"
          type="button"
          disabled={!dirty || busy}
          onClick={() => {
            setDraft(toDraft(query.data));
            setDirty(false);
            setError('');
            setStatus('');
          }}
        >
          Reset
        </button>
        <button className="button-default active border" type="submit" disabled={!dirty || busy}>
          {busy ? 'Checking…' : 'Preview & save'}
        </button>
      </div>
      {error && (
        <p role="alert" className="timezone-settings-error">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="timezone-settings-status">
          {status}
        </p>
      )}
    </form>
  );
}
