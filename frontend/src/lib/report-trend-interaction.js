export const nearestTrendIndex = (clientX, rect, length, geometry) => {
  if (!length || !rect.width) return null;
  if (length === 1) return 0;
  const x = ((clientX - rect.left) / rect.width) * geometry.width;
  const ratio = (x - geometry.left) / (geometry.width - geometry.left - geometry.right);
  return Math.max(0, Math.min(length - 1, Math.round(ratio * (length - 1))));
};

export const keyboardTrendIndex = (key, index, length) => {
  if (!length) return null;
  if (key === "Escape") return null;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  if (key === "ArrowRight" || key === "ArrowUp") return Math.min(length - 1, (index ?? -1) + 1);
  if (key === "ArrowLeft" || key === "ArrowDown") return Math.max(0, (index ?? 1) - 1);
  return index;
};

export const fullTrendDate = (label) => {
  // Interpret date-only chart labels in UTC so local timezone cannot shift the day.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(label))) return String(label || "Unknown date");
  const date = new Date(`${label}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? label : new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(date);
};

export const trendSeriesLabel = (line) => line.label ||
  ({ created: "Created", completed: "Completed", reopened: "Reopened" }[line.key] || line.key);

export const trendValue = (row, key) => {
  const value = Number(row?.[key] ?? 0);
  return Number.isFinite(value) ? value : 0;
};
