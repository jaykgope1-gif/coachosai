import { shortDate } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { Gauge } from "lucide-react";

const money = (usd: number) => (usd < 0.01 && usd > 0 ? "< $0.01" : `$${usd.toFixed(2)}`);

/** Founder-only: AI requests per day, so spending is visible early. */
export default function AdminAiUsage() {
  const usage = trpc.admin.aiUsage.useQuery(undefined, { refetchInterval: 60_000 });
  const data = usage.data;
  const days = new Map<string, { program: number; summary: number; message: number; failures: number; tokens: number; usd: number }>();
  for (const row of data?.rows ?? []) {
    const day = days.get(row.day) ?? { program: 0, summary: 0, message: 0, failures: 0, tokens: 0, usd: 0 };
    day[row.kind] += row.calls;
    day.failures += row.failures;
    day.tokens += row.inputTokens + row.outputTokens;
    day.usd += row.estimatedUsd;
    days.set(row.day, day);
  }
  const list = [...days.entries()];
  const today = list[0]?.[0] === new Date().toLocaleDateString("en-CA") ? list[0][1] : undefined;
  const total = list.reduce((sum, [, day]) => ({ calls: sum.calls + day.program + day.summary + day.message, usd: sum.usd + day.usd }), { calls: 0, usd: 0 });

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">AI usage</h1>
        <p className="mt-2 text-sm text-soft">
          Every request sent to Google Gemini, counted per day (retries and failures included). Costs are estimates at the paid
          list price of ${data?.inputPricePerMillion ?? 0.5} / ${data?.outputPricePerMillion ?? 3} per million input / output
          tokens; on the free tier they cost nothing. Check Google's billing page for real charges.
        </p>
      </header>

      {usage.error ? (
        <div className="card-surface p-5">
          <p className="text-sm text-soft">{usage.error.message}</p>
          <button type="button" onClick={() => usage.refetch()} className="mt-3 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground">
            Try again
          </button>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "Requests today", value: String(today ? today.program + today.summary + today.message : 0) },
              { label: "Est. cost today", value: money(today?.usd ?? 0) },
              { label: "Requests, 30 days", value: String(total.calls) },
              { label: "Est. cost, 30 days", value: money(total.usd) },
            ].map(card => (
              <div key={card.label} className="card-surface p-4">
                <div className="label-caps">{card.label}</div>
                <div className="tnum mt-1 text-2xl font-semibold">{usage.isLoading ? "…" : card.value}</div>
              </div>
            ))}
          </section>

          <section className="card-surface animate-rise overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-3">
              <div className="flex items-center gap-2">
                <Gauge className="h-4 w-4 text-soft" />
                <h2 className="text-sm font-semibold">Last 30 days</h2>
              </div>
              <span className="text-xs text-soft">
                Model: {data?.model ?? "…"} · key {data?.keyConfigured ? "set" : "MISSING (AI features off)"}
              </span>
            </div>
            {list.length === 0 ? (
              <p className="border-t border-border px-4 py-5 text-sm text-soft">No AI requests yet in the last 30 days.</p>
            ) : (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-soft">
                    <tr>
                      {["Day", "Program drafts", "Check-in summaries", "Message drafts", "Failed", "Tokens", "Est. cost"].map(h => (
                        <th key={h} className="px-4 py-2 font-semibold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="tnum">
                    {list.map(([day, row]) => (
                      <tr key={day} className="border-t border-border">
                        <td className="px-4 py-2">{shortDate(day)}</td>
                        <td className="px-4 py-2">{row.program}</td>
                        <td className="px-4 py-2">{row.summary}</td>
                        <td className="px-4 py-2">{row.message}</td>
                        <td className={row.failures ? "px-4 py-2 text-warn" : "px-4 py-2"}>{row.failures}</td>
                        <td className="px-4 py-2">{row.tokens.toLocaleString()}</td>
                        <td className="px-4 py-2">{money(row.usd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
