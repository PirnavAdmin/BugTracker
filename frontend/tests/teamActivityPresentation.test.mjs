import test from "node:test";
import assert from "node:assert/strict";
import { formatRelativeActivity } from "../src/lib/team-activity-presentation.js";
import { formatDateTime } from "../src/lib/date-time.js";

const now = Date.parse("2026-12-02T10:00:00Z");
test("last activity uses elapsed minutes, hours, days and older units without changing timestamps", () => {
  for (const [age, label] of [[0, "Just now"], [59000, "Just now"], [60000, "1 minute ago"],
    [300000, "5 minutes ago"], [3600000, "1 hour ago"], [86400000, "1 day ago"],
    [2592000000, "1 month ago"], [31536000000, "1 year ago"]]) {
    assert.equal(formatRelativeActivity(new Date(now - age).toISOString(), now), label);
  }
});

test("missing and invalid activity dates have a clear fallback; clock skew never shows negative elapsed time", () => {
  for (const value of [null, undefined, "", "invalid"]) {
    assert.equal(formatRelativeActivity(value, now), "No activity recorded");
  }
  assert.equal(formatRelativeActivity("2026-12-02T10:00:05Z", now), "Just now");
});

test("equivalent timezone offsets give the same elapsed time, while the shared full date stays in IST", () => {
  assert.equal(formatRelativeActivity("2026-12-02T15:25:00+05:30", now), "5 minutes ago");
  assert.equal(formatRelativeActivity("2026-12-02T09:55:00Z", now), "5 minutes ago");
  assert.equal(formatDateTime("2026-12-01T23:45:00Z"), "02 Dec 2026, 05:15 AM");
});
