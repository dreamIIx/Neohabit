import React, { useEffect } from 'react';
import { differenceInDays } from 'date-fns';
import { useSelector, useDispatch } from 'react-redux';
import { Icon } from '@mdi/react';
import {
  mdiPlusBox,
  mdiMinusBox,
  mdiDelete,
  mdiCheckboxBlankOutline,
  mdiInformation,
} from '@mdi/js';
import {
  useCreateHabitDataPointMutation,
  useDeleteAllHabitDataPointsBetweenDatesMutation,
  useReduceHabitDataPointsBetweenDatesByAmountMutation,
} from '../state/services/habitData';
import { useGetSettingsQuery, useUpdateSettingsMutation } from '../state/services/settings';
import { useGetTimezoneSettingsQuery } from '../state/services/timezoneSettings';
import { changeCellActions } from '../state/features/cellTip/cellTipSlice';
import adjustTooltip from '../utils/adjustTooltip';
import { formatDate, getISODate } from '../utils/dates';
import { formatUTCOffset } from '../utils/entryTimezones';
import { resolveTimezoneForDate } from '../utils/timezoneSettings';

function formatPeriod(isPeriod, dateStart, dateEnd = undefined) {
  const formattedDateStart = formatDate(dateStart);
  let period = formattedDateStart;
  if (isPeriod) {
    const formattedDateEnd = formatDate(dateEnd);
    period += ` - ${formattedDateEnd}`;
    period += ` (${differenceInDays(dateEnd, dateStart) + 1} days)`;
  }
  return period;
}

function setCellTipActions(actions) {
  document.querySelector('#cell-tip-actions-counter').value = actions;
}

function getParentCell(cell) {
  if (cell.classList.contains('cell-fraction') || cell.classList.contains('cell-numeric')) {
    return cell.parentElement.parentElement.matches('.cell-period')
      ? cell.parentElement.parentElement
      : cell.parentElement;
  }
  return cell.parentElement.matches('.cell-period') ? cell.parentElement : cell;
}

let activeCell;

function positionCellTip() {
  const cellTip = document.querySelector('.cell-tip');
  if (!activeCell || !cellTip) return;

  const rect = activeCell.getBoundingClientRect();
  const parent =
    document.querySelector('.habit-heatmap-container') ||
    document.querySelector('.overview-container');
  adjustTooltip(cellTip, rect, parent);

  const margin = 10;
  const viewportTop = window.scrollY + margin;
  const viewportBottom = window.scrollY + window.innerHeight - margin;
  const tipHeight = cellTip.getBoundingClientRect().height;
  const above = window.scrollY + rect.y - tipHeight - margin;
  const below = window.scrollY + rect.bottom + margin;
  let top = above;

  // Small screens and landscape phones may not have enough room above a cell.
  if (above < viewportTop && below + tipHeight <= viewportBottom) {
    top = below;
  }
  const maxTop = Math.max(viewportTop, viewportBottom - tipHeight);
  top = Math.min(Math.max(top, viewportTop), maxTop);
  cellTip.style.top = `${top}px`;
}

function renderTimezoneButtons(container, timezones = []) {
  const timezoneContainer = container;
  timezoneContainer.replaceChildren();
  if (!timezones.length) {
    timezoneContainer.hidden = true;
    return;
  }

  const prefix = document.createElement('span');
  prefix.textContent = `Timezone${timezones.length > 1 ? 's' : ''}:`;
  timezoneContainer.append(prefix);

  timezones.forEach(({ timezone, offsetMinutes }) => {
    const shortLabel = formatUTCOffset(offsetMinutes);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cell-tip-timezone-button';
    button.textContent = shortLabel;
    button.title = `Show ${timezone}`;
    button.setAttribute('aria-label', `Show ${timezone}`);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const expanded = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(expanded));
      button.textContent = expanded ? timezone : shortLabel;
      button.title = expanded ? `Show ${shortLabel}` : `Show ${timezone}`;
      button.setAttribute('aria-label', button.title);
      positionCellTip();
    });
    timezoneContainer.append(button);
  });
  timezoneContainer.hidden = false;
}

function changeCellOffset(e, tipContent, actions, override = false) {
  const cellTip = document.querySelector('.cell-tip');
  if (cellTip.classList.contains('fixated') && !override) return 0;
  activeCell = getParentCell(e.target);
  setCellTipActions(actions);
  const period = formatPeriod(tipContent.isPeriod, tipContent.dateStart, tipContent.dateEnd);
  cellTip.firstChild.nextSibling.textContent = `Period: ${period}`;
  renderTimezoneButtons(cellTip.querySelector('.cell-tip-timezone'), tipContent.timezones);
  cellTip.classList.remove('hidden');
  positionCellTip();
  return 0;
}

function hideTip() {
  const cellTip = document.querySelector('.cell-tip');
  if (cellTip.classList.contains('fixated')) return 0;
  cellTip.classList.add('hidden');
  cellTip.style.top = '0px';
  activeCell = undefined;
  return 0;
}

function fixateCellTip(e) {
  e.stopPropagation();
  const cellTip = document.querySelector('.cell-tip');
  cellTip.classList.add('fixated');
}

function unfixateAndHideCellTip() {
  const cellTip = document.querySelector('.cell-tip');
  cellTip.classList.remove('fixated');
  hideTip();
}

export default function CellTip() {
  const dispatch = useDispatch();
  useEffect(() => {
    document.addEventListener('click', unfixateAndHideCellTip);
    window.addEventListener('resize', positionCellTip);
    return () => {
      document.removeEventListener('click', unfixateAndHideCellTip);
      window.removeEventListener('resize', positionCellTip);
    };
  });
  const { habitID, dateStart, dateEnd, actions, timezones } = useSelector((state) => state.cellTip);
  const [deleteAllHabitDataPointsBetweenDates] = useDeleteAllHabitDataPointsBetweenDatesMutation();
  const [reduceHabitDataPointsBetweenDatesByAmount] =
    useReduceHabitDataPointsBetweenDatesByAmountMutation();
  const [createHabitDataPoint] = useCreateHabitDataPointMutation();
  const settings = useGetSettingsQuery();
  const timezoneSettings = useGetTimezoneSettingsQuery();
  const hintHidden = settings.data.hide_cell_hint;
  const [updateSettings] = useUpdateSettingsMutation();
  const getStablePeriodValues = () => ({
    entry_date_start: getISODate(new Date(dateStart)),
    entry_date_end: getISODate(new Date(dateEnd)),
  });
  const getStablePointValues = () => {
    const entryDate = getISODate(new Date(dateStart));
    const existingTimezones = [
      ...new Set(
        timezones
          .map((entry) => entry.timezone)
          .filter((timezone) => timezone && timezone !== 'Unknown'),
      ),
    ];
    const originTimezone =
      existingTimezones.length === 1
        ? existingTimezones[0]
        : resolveTimezoneForDate(`${entryDate}T12:00:00.000Z`, timezoneSettings.data);
    return {
      entry_date: entryDate,
      origin_timezone: originTimezone,
      date_is_calendar_only: true,
    };
  };

  return (
    <div
      id={`${habitID}-${dateStart}`}
      className={`cell-tip hidden ${hintHidden ? 'hint-hidden' : ''}`}
      onMouseLeave={unfixateAndHideCellTip}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="cell-tip-actions">
        <p className="cell-tip-actions-text">Actions:</p>
        <div className="cell-tip-actions-controls">
          <button
            className="centering"
            title="Delete 1 completed action in this period"
            onClick={() => {
              if (actions > 0) {
                reduceHabitDataPointsBetweenDatesByAmount({
                  habitID,
                  values: {
                    period_start: new Date(dateStart),
                    period_end: new Date(dateEnd),
                    ...getStablePeriodValues(),
                    amount: 1,
                  },
                });
              }
              setCellTipActions(Math.max(actions - 1, 0));
              dispatch(changeCellActions({ actions: Math.max(actions - 1, 0) }));
            }}
          >
            <Icon path={mdiMinusBox} className="icon tiny" />
          </button>
          <input
            id="cell-tip-actions-counter"
            type="number"
            min="0"
            max="2000000000"
            onMouseLeave={(e) => e.target.blur()}
            onBlur={(e) => {
              if (+e.target.value > 2e9) return;
              const diff = +e.target.value - actions;
              if (diff > 0) {
                createHabitDataPoint({
                  habitID,
                  values: {
                    date: new Date(dateStart),
                    value: diff,
                    ...getStablePointValues(),
                  },
                });
              } else if (diff < 0) {
                reduceHabitDataPointsBetweenDatesByAmount({
                  habitID,
                  values: {
                    period_start: new Date(dateStart),
                    period_end: new Date(dateEnd),
                    ...getStablePeriodValues(),
                    amount: -diff,
                  },
                });
              }
              setCellTipActions(+e.target.value);
              dispatch(changeCellActions({ actions: +e.target.value }));
            }}
          ></input>
          <button
            className="centering"
            title="Add 1 completed action in this period"
            onClick={() => {
              createHabitDataPoint({
                habitID,
                values: {
                  date: new Date(dateStart),
                  value: 1,
                  ...getStablePointValues(),
                },
              });
              setCellTipActions(actions + 1);
              dispatch(changeCellActions({ actions: actions + 1 }));
            }}
          >
            <Icon path={mdiPlusBox} className="icon tiny" />
          </button>
          <button
            className="centering"
            title="Delete all actions in this period"
            style={{ marginLeft: '3px' }}
            onClick={() => {
              deleteAllHabitDataPointsBetweenDates({
                habitID,
                values: {
                  period_start: new Date(dateStart),
                  period_end: new Date(dateEnd),
                  ...getStablePeriodValues(),
                },
              });
              setCellTipActions(0);
              dispatch(changeCellActions({ actions: 0 }));
            }}
          >
            <Icon path={mdiDelete} className="icon tiny" />
          </button>
        </div>
      </div>
      <p className="cell-tip-period"></p>
      <div className="cell-tip-timezone" hidden></div>
      {!hintHidden && (
        <>
          <hr />
          <div className="cell-tip-i">
            <Icon path={mdiInformation} className="icon tiny" />
            <div>
              <p className="cell-tip-period">Click to access this window</p>
              <div className="cell-tip-i-hide">
                <button
                  className="centering"
                  onClick={() => updateSettings({ values: { hide_cell_hint: true } })}
                >
                  <Icon path={mdiCheckboxBlankOutline} className="icon smol" />
                </button>
                <p>Don&apos;t show again</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export {
  hideTip,
  formatDate,
  formatPeriod,
  changeCellOffset,
  fixateCellTip,
  unfixateAndHideCellTip,
};
