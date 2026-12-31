import { useSearchParams } from 'react-router-dom';
import { isValid, startOfDay } from 'date-fns';
import { getISODate, parseLocalDate } from '../utils/dates';

export default function useValidatedDatePeriodParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  const validateDateParam = (name) => {
    const raw = searchParams.get(name);
    if (!raw) return { date: undefined, error: false };

    const date = startOfDay(parseLocalDate(raw));
    const error = !isValid(date) || getISODate(date) !== raw;
    if (error) {
      searchParams.delete(name);
      setSearchParams(searchParams);
      return { date: undefined, error };
    }
    return { date, error };
  };

  const { date: dateStartURL, error: dateStartError } = validateDateParam('from');
  const { date: dateEndURL, error: dateEndError } = validateDateParam('to');

  return {
    dateStartURL: dateStartError ? undefined : dateStartURL,
    dateEndURL: dateEndError ? undefined : dateEndURL,
  };
}
