export const IST_TIME_ZONE = 'Asia/Kolkata';

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toDate(value: string | Date): Date {
  return typeof value === 'string' ? new Date(value) : value;
}

/** Formats a UTC timestamp as an IST day label, e.g. "Tue 22 Dec". */
export function formatIstDay(value: string | Date): string {
  return dayFormatter.format(toDate(value)).replace(',', '');
}

/** Formats a UTC timestamp as a 24-hour IST time, e.g. "14:00". */
export function formatIstTime(value: string | Date): string {
  return timeFormatter.format(toDate(value));
}

/** Returns the IST calendar day key (`YYYY-MM-DD`) for a UTC timestamp. */
export function formatIstDayKey(value: string | Date): string {
  const parts = dayKeyFormatter.formatToParts(toDate(value));
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  return `${year}-${month}-${day}`;
}

/** Formats a UTC timestamp as an IST day and time, e.g. "Tue 22 Dec, 14:00". */
export function formatIstDateTime(value: string | Date): string {
  return `${formatIstDay(value)}, ${formatIstTime(value)}`;
}
