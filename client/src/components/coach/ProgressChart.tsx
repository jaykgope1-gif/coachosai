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
  const [metric, setMetric] = useState<Metric>("weight");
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
                "tap rounded-full px-3 py-1.5 text-sm font-semibold transition-colors " +
                (metric === option.key
                  ? "bg-lime text-lime-foreground"
                  : "text-soft hover:text-foreground")
              }
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="tnum text-right">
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
            {delta.toFixed(1)} {unit} over {values.length} weeks
          </div>
        </div>
      </div>

      <div className="h-56 w-full sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -4 }}>
            <defs>
              <linearGradient id="accentFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--brand-lime)" stopOpacity={0.32} />
                <stop offset="100%" stopColor="var(--brand-lime)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "#B4BBCB", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={value => String(value).replace("Week ", "W")}
            />
            <YAxis
              domain={["dataMin - 2", "dataMax + 2"]}
              tick={{ fill: "#B4BBCB", fontSize: 12 }}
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
              labelStyle={{ color: "#B4BBCB" }}
              formatter={value => [`${value} kg`, isLift ? focusLift : "Body weight"]}
            />
            <Area
              type="monotone"
              dataKey={isLift ? "liftKg" : "weightKg"}
              stroke="var(--brand-lime)"
              strokeWidth={2}
              fill="url(#accentFill)"
              connectNulls
              dot={{ r: 2.5, fill: "var(--brand-lime)", strokeWidth: 0 }}
              activeDot={{ r: 4, fill: "var(--brand-lime)", strokeWidth: 0 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}