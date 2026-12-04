import { useId, useState } from "react";
import { fullTrendDate, keyboardTrendIndex, nearestTrendIndex, trendSeriesLabel, trendValue } from "@/lib/report-trend-interaction";

const navigationKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Escape"]);

export default function ReportTrendInteraction({ data, lines, geometry, children, onDrill, label = "Trend date" }) {
  const [selection, setSelection] = useState(null);
  const instructionsId = useId();
  // Discard a selection if report filters replace the rows while a tooltip is open.
  const activeIndex = selection?.data === data ? selection.index : null;
  const row = activeIndex == null ? null : data[activeIndex];
  const date = row ? fullTrendDate(row.label || row.name) : "";
  const summary = row ? `${date}. ${lines.map((line) => `${trendSeriesLabel(line)}: ${trendValue(row, line.key)}`).join(". ")}` : "";
  const select = (index) => setSelection(index == null ? null : { data, index });
  const selectPointer = (event) => select(nearestTrendIndex(
    event.clientX, event.currentTarget.getBoundingClientRect(), data.length, geometry,
  ));
  const x = activeIndex == null ? 0 : geometry.left + (data.length > 1
    ? activeIndex / (data.length - 1) : 0.5) * (geometry.width - geometry.left - geometry.right);
  const position = (x / geometry.width) * 100;

  return (
    <div className="relative touch-pan-y rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
      role="slider" tabIndex={data.length ? 0 : -1} aria-label={label}
      aria-orientation="horizontal" aria-valuemin={1} aria-valuemax={Math.max(1, data.length)}
      aria-valuenow={(activeIndex ?? 0) + 1} aria-valuetext={summary || "Focus to explore date values"}
      aria-describedby={instructionsId}
      onFocus={() => { if (data.length) setSelection((current) => current?.data === data ? current : { data, index: 0 }); }}
      onBlur={() => select(null)}
      onKeyDown={(event) => {
        if (navigationKeys.has(event.key)) {
          event.preventDefault();
          select(keyboardTrendIndex(event.key, activeIndex, data.length));
        } else if (event.key === "Enter" && row && onDrill) {
          event.preventDefault();
          onDrill(row);
        }
      }}
      onPointerDown={(event) => {
        selectPointer(event);
        if (event.pointerType !== "mouse" && !onDrill) event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={selectPointer}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => select(null)}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse" && event.currentTarget.ownerDocument.activeElement !== event.currentTarget) select(null);
      }}>
      {children(activeIndex)}
      <span id={instructionsId} className="sr-only">
        Use arrow keys to explore dates, Home or End for the first or last date, and Escape to dismiss.
        {onDrill ? " Press Enter to open date details." : ""}
      </span>
      {row ? (
        <div role="tooltip" className="pointer-events-none absolute top-2 z-10 w-56 max-w-[calc(100%_-_16px)] rounded-2xl border border-slate-200 bg-white/95 p-3 text-xs text-slate-900 shadow-lg dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 print:hidden"
          style={{ left: `${position}%`, transform: `translateX(-${position}%)` }}>
          <p className="mb-2 font-semibold">{date}</p>
          <dl className="space-y-1">
            {lines.map((line) => (
              <div key={line.key} className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: line.color }} />
                  {trendSeriesLabel(line)}
                </dt>
                <dd className="font-semibold tabular-nums" style={{ color: line.color }}>{trendValue(row, line.key)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
