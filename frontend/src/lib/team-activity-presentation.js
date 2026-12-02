import { INDIAN_LOCALE } from "./date-time.js";

const relativeTime = new Intl.RelativeTimeFormat(INDIAN_LOCALE, { numeric: "always" });

export const formatRelativeActivity = (value, now = Date.now()) => {
  const timestamp = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(timestamp)) return "No activity recorded";
  const seconds = Math.max(0, (now - timestamp) / 1000);
  if (seconds < 60) return "Just now";
  for (const [unit, duration] of [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]]) {
    if (seconds >= duration) return relativeTime.format(-Math.floor(seconds / duration), unit);
  }
};
