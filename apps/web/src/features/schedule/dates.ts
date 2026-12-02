const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function parts(date: string) {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return {
    day: utc.getUTCDate(),
    weekday: WEEKDAYS[utc.getUTCDay()] ?? "",
    month: MONTHS[utc.getUTCMonth()] ?? "",
    year: utc.getUTCFullYear(),
  };
}

/** `2026-03-06` + 1 → `2026-03-07`. Calendar maths in UTC, so no timezone or DST surprises. */
export function addDays(date: string, delta: number): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

/** `2026-03-06` → `Friday 6 March 2026`. */
export function formatDayTitle(date: string): string {
  const { weekday, day, month, year } = parts(date);
  return `${weekday} ${day} ${month} ${year}`;
}

/** `2026-03-05T17:00` → `Now: Thu 5 Mar 2026, 17:00 (pinned)`. */
export function formatPinnedNow(now: string): string {
  const [date = "", time = ""] = now.split("T");
  const { weekday, day, month, year } = parts(date);
  return `Now: ${weekday.slice(0, 3)} ${day} ${month.slice(0, 3)} ${year}, ${time} (pinned)`;
}

/** `2026-03-06` → `Fri 6 Mar`. */
export function formatShortDate(date: string): string {
  const { weekday, day, month } = parts(date);
  return `${weekday.slice(0, 3)} ${day} ${month.slice(0, 3)}`;
}
