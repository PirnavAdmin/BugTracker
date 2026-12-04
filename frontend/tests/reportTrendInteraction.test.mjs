import test from "node:test";
import assert from "node:assert/strict";
import { fullTrendDate, keyboardTrendIndex, nearestTrendIndex, trendSeriesLabel, trendValue } from "../src/lib/report-trend-interaction.js";

const geometry = { width: 640, left: 42, right: 22 };

test("pointer selection follows the existing SVG geometry at desktop/mobile sizes and chart edges", () => {
  for (const width of [640, 320, 180]) {
    const rect = { left: 100, width };
    for (let index = 0; index < 14; index++) {
      const x = (42 + index / 13 * 576) / 640 * width + rect.left;
      assert.equal(nearestTrendIndex(x, rect, 14, geometry), index);
    }
    assert.equal(nearestTrendIndex(-100, rect, 14, geometry), 0);
    assert.equal(nearestTrendIndex(2000, rect, 14, geometry), 13);
    assert.equal(nearestTrendIndex(rect.left + width * 0.52, rect, 3, geometry), 1);
  }
  assert.equal(nearestTrendIndex(0, { left: 0, width: 320 }, 0, geometry), null);
  assert.equal(nearestTrendIndex(0, { left: 0, width: 0 }, 3, geometry), null);
  assert.equal(nearestTrendIndex(20, { left: 0, width: 320 }, 1, geometry), 0);
});

test("keyboard navigation visits all dates, clamps at edges, and supports Home/End/Escape", () => {
  let index = null;
  for (let expected = 0; expected < 14; expected++) {
    index = keyboardTrendIndex("ArrowRight", index, 14);
    assert.equal(index, expected);
  }
  assert.equal(keyboardTrendIndex("ArrowRight", index, 14), 13);
  assert.equal(keyboardTrendIndex("Home", index, 14), 0);
  assert.equal(keyboardTrendIndex("ArrowLeft", 0, 14), 0);
  assert.equal(keyboardTrendIndex("End", 0, 14), 13);
  assert.equal(keyboardTrendIndex("ArrowUp", 1, 14), 2);
  assert.equal(keyboardTrendIndex("ArrowDown", 1, 14), 0);
  assert.equal(keyboardTrendIndex("Escape", 13, 14), null);
  assert.equal(keyboardTrendIndex("End", 0, 0), null);
});

test("tooltip presents the full date without timezone shifts and preserves zero counts and source rows", () => {
  assert.equal(fullTrendDate("2026-12-02"), "2 December 2026");
  assert.equal(fullTrendDate("Unknown"), "Unknown");
  const row = Object.freeze({ label: "2026-12-02", created: 0, completed: 0 });
  assert.equal(trendValue(row, "created"), 0);
  assert.equal(trendValue(row, "completed"), 0);
  assert.equal(trendValue({ completed: 12 }, "completed"), 12);
  assert.equal(trendSeriesLabel({ key: "created" }), "Created");
  assert.equal(trendSeriesLabel({ key: "completed" }), "Completed");
  assert.equal(trendSeriesLabel({ key: "completed", label: "Done" }), "Done");
  assert.deepEqual(row, { label: "2026-12-02", created: 0, completed: 0 });
});
