import api from './api';

export const timezoneSettingsApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getTimezoneSettings: builder.query({
      query: () => ({ url: 'timezone_settings' }),
      providesTags: ['TimezoneSettings'],
    }),
    previewTimezoneSettings: builder.mutation({
      query: (values) => ({
        url: 'timezone_settings/preview',
        body: values,
        method: 'POST',
      }),
    }),
    updateTimezoneSettings: builder.mutation({
      query: (values) => ({
        url: 'timezone_settings',
        body: values,
        method: 'PUT',
      }),
      invalidatesTags: ['TimezoneSettings', 'Habits', 'Projects', 'HabitsOutsideProjects'],
    }),
  }),
});

export const {
  useGetTimezoneSettingsQuery,
  usePreviewTimezoneSettingsMutation,
  useUpdateTimezoneSettingsMutation,
} = timezoneSettingsApi;
