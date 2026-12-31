import api from './api';
import { habitApi } from './habit';
import { projectApi } from './project';
import { findFirstIndexBsearch } from '../../utils/binarySearch';
import { compareHabitDataPoints } from '../../utils/dates';
import { getPeriodBounds } from '../../utils/habitDataPeriod';

export const habitDataApi = api.injectEndpoints({
  endpoints: (builder) => ({
    createHabitDataPoint: builder.mutation({
      query: ({ habitID, values }) => ({
        url: `habit/${habitID}/data_point`,
        body: values,
        method: 'POST',
      }),
      async onQueryStarted({ habitID, values }, { dispatch }) {
        const isAfterDataPoint = (dataPoint) => compareHabitDataPoints(values, dataPoint) <= 0;
        const addDataPointToHabit = (habit) => {
          if (habit) {
            const i = findFirstIndexBsearch(habit.data, isAfterDataPoint);
            if (i !== -1) {
              habit.data.splice(i, 0, values);
            } else {
              habit.data.push(values);
            }
          }
        };

        dispatch(
          projectApi.util.updateQueryData('getProjects', undefined, (draft) => {
            draft.forEach((project) => {
              addDataPointToHabit(project.habits.find((h) => h.id === habitID));
            });
          }),
        );

        dispatch(
          habitApi.util.updateQueryData('getHabits', undefined, (draft) => {
            addDataPointToHabit(draft.find((h) => h.id === habitID));
          }),
        );

        dispatch(
          habitApi.util.updateQueryData('getHabitsOutsideProjects', undefined, (draft) => {
            addDataPointToHabit(draft.find((h) => h.id === habitID));
          }),
        );
      },
    }),
    reduceHabitDataPointsBetweenDatesByAmount: builder.mutation({
      query: ({ habitID, values }) => ({
        url: `habit/${habitID}/data_points/reduce_period`,
        body: values,
        method: 'POST',
      }),
      async onQueryStarted({ habitID, values }, { dispatch }) {
        const reduceDataPointsBetweenDatesByAmount = (habit) => {
          if (habit) {
            const { first, afterLast } = getPeriodBounds(habit.data, values);
            const last = (afterLast !== -1 ? afterLast : habit.data.length) - 1;
            let remainingAmount = values.amount;
            if (first !== -1) {
              // Match the backend: reduce the newest points in the period first.
              for (let k = last; k >= first && remainingAmount > 0; k -= 1) {
                const d = habit.data[k];
                if (d.value <= remainingAmount) {
                  remainingAmount -= d.value;
                  d.value = 0;
                } else {
                  d.value -= remainingAmount;
                  remainingAmount = 0;
                }
              }
            }
          }
        };

        dispatch(
          projectApi.util.updateQueryData('getProjects', undefined, (draft) => {
            draft.forEach((project) => {
              reduceDataPointsBetweenDatesByAmount(project.habits.find((h) => h.id === habitID));
            });
          }),
        );

        dispatch(
          habitApi.util.updateQueryData('getHabits', undefined, (draft) => {
            reduceDataPointsBetweenDatesByAmount(draft.find((h) => h.id === habitID));
          }),
        );

        dispatch(
          habitApi.util.updateQueryData('getHabitsOutsideProjects', undefined, (draft) => {
            reduceDataPointsBetweenDatesByAmount(draft.find((h) => h.id === habitID));
          }),
        );
      },
    }),
    deleteAllHabitDataPointsBetweenDates: builder.mutation({
      query: ({ habitID, values }) => ({
        url: `habit/${habitID}/data_points/delete_period`,
        body: values,
        method: 'DELETE',
      }),
      async onQueryStarted({ habitID, values }, { dispatch }) {
        const deleteAllDataPointsBetweenDates = (habit) => {
          if (habit) {
            const { first, afterLast } = getPeriodBounds(habit.data, values);
            if (first !== -1) {
              const deleteCount = (afterLast !== -1 ? afterLast : habit.data.length) - first;
              if (deleteCount > 0) habit.data.splice(first, deleteCount);
            }
          }
        };

        dispatch(
          projectApi.util.updateQueryData('getProjects', undefined, (draft) => {
            draft.forEach((project) => {
              deleteAllDataPointsBetweenDates(project.habits.find((h) => h.id === habitID));
            });
          }),
        );

        dispatch(
          habitApi.util.updateQueryData('getHabits', undefined, (draft) => {
            deleteAllDataPointsBetweenDates(draft.find((h) => h.id === habitID));
          }),
        );

        dispatch(
          habitApi.util.updateQueryData('getHabitsOutsideProjects', undefined, (draft) => {
            deleteAllDataPointsBetweenDates(draft.find((h) => h.id === habitID));
          }),
        );
      },
    }),
  }),
});

export const {
  useCreateHabitDataPointMutation,
  useDeleteAllHabitDataPointsBetweenDatesMutation,
  useReduceHabitDataPointsBetweenDatesByAmountMutation,
} = habitDataApi;
