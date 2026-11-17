import type { ProgressPoint } from "@shared/coach";
import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Metric = "weight" | "lift";

/**
 * Progress is the visual signature of the product, so it gets the lime pulse
 * while everything around it stays quiet.
 */
export function ProgressChart({
  points,
  focusLift,
}: {
  points: ProgressPoint[];
  focusLift: string;
}) {
  // Start on whichever measure has data (a client may log lifts but never weigh in).
  const hasWeight = points.some(point => point.weightKg !== null);
  const [metric, setMetric] = useState<Metric>(hasWeight || !points.some(point => point.liftKg !== null) ? "weight" : "lift");
  const isLift = metric === "lift";
  // Weeks with nothing logged for this metric are null: skip them in the totals.
  const values = points
    .map(point => (isLift ? point.liftKg : point.weightKg))
    .filter((value): value is number => value !== null);
  const first = values[0] ?? 0;
  const last = values[values.length - 1] ?? 0;
  const delta = last - first;
  const unit = "kg";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-border bg-white/4 p-0.5">
          {(
            [
              { key: "weight", label: "Body weight" },
              { key: "lift", label: focusLift },
            ] as const
          ).map(option => (
            <button
              key={option.key}
              type="button"
              onClick={() => setMetric(option.key)}
              className={
                "min-h-11 rounded-full px-3.5 text-xs font-semibold transition-colors " +
                (metric === option.key
                  ? "bg-lime text-lime-foreground"
                  : "text-soft hover:text-foreground")
              }
            >
              {option.label}
            </button>
          ))}
        </div>
        {values.length > 0 && <div className="tnum text-right">
          <div className="text-2xl font-semibold">
            {last.toFixed(1)}
            <span className="ml-1 text-sm font-medium text-soft">{unit}</span>
          </div>
          <div
            className={
              "text-xs font-semibold " +
              (delta >= 0 ? "text-lime" : "text-warn")
            }
          >
            {delta >= 0 ? "+" : ""}
            {delta.toFixed(1)} {unit} over {values.length} {values.length === 1 ? "week" : "weeks"}
          </div>
        </div>}
      </div>

      {values.length === 0 ? (
        <p className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-soft">
          {isLift ? `No ${focusLift} logged yet.` : "No body weight logged yet."} It shows here once the client logs it (or you add it).
        </p>
      ) : (
      <div className="h-56 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <defs>
              <linearGradient id="limeFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C6FF3D" stopOpacity={0.32} />
                <stop offset="100%" stopColor="#C6FF3D" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "#A0A7B8", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={value => String(value).replace("Week ", "W")}
            />
            <YAxis
              domain={["dataMin - 2", "dataMax + 2"]}
              tick={{ fill: "#A0A7B8", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip
              contentStyle={{
                background: "#131B31",
                border: "1px solid rgba(255,255,255,0.09)",
                borderRadius: 12,
                color: "#FFFFFF",
                fontSize: 12,
              }}
              labelStyle={{ color: "#A0A7B8" }}
              formatter={value => [`${value} kg`, isLift ? focusLift : "Body weight"]}
            />
            <Area
              type="monotone"
              dataKey={isLift ? "liftKg" : "weightKg"}
              stroke="#C6FF3D"
              strokeWidth={2}
              fill="url(#limeFill)"
              connectNulls
              dot={{ r: 2.5, fill: "#C6FF3D", strokeWidth: 0 }}
              activeDot={{ r: 4, fill: "#C6FF3D", strokeWidth: 0 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      )}
    </div>
  );
}