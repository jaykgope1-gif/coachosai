import { sendAlert } from "./_core/errorLog";

/**
 * Early warnings for the founder (via ALERT_WEBHOOK_URL, e.g. a Discord
 * channel on your phone). Each kind of event is counted in a time window;
 * crossing the threshold sends one alert for that window. Alerts never
 * contain emails, names, links or client details.
 */
export type SpikeKind = "loginFailed" | "signup" | "accessRequest" | "linkGuessing" | "serverErrors";

const MINUTE = 60 * 1000;
export const SPIKE_RULES: Record<SpikeKind, { threshold: number; windowMs: number; text: string }> = {
  loginFailed: { threshold: 30, windowMs: 15 * MINUTE, text: "30 failed logins in 15 minutes across CoachOS. Someone may be guessing passwords." },
  signup: { threshold: 10, windowMs: 60 * MINUTE, text: "10 new coach accounts in the last hour, more than usual. Check Admin → Coaches." },
  accessRequest: { threshold: 15, windowMs: 60 * MINUTE, text: "15 beta access requests in the last hour. It could be a bot: check Admin → Access requests." },
  linkGuessing: { threshold: 1, windowMs: 60 * MINUTE, text: "An address was blocked for guessing private client links (it can't look up any link for an hour)." },
  serverErrors: { threshold: 20, windowMs: 10 * MINUTE, text: "20 server errors in 10 minutes. Check the runtime logs in DigitalOcean." },
};

const windows = new Map<SpikeKind, { start: number; count: number; alerted: boolean }>();

/** Counts one event; alerts once when a window crosses its threshold. */
export function noteEvent(kind: SpikeKind, now = Date.now()): void {
  const rule = SPIKE_RULES[kind];
  let window = windows.get(kind);
  if (!window || now - window.start >= rule.windowMs) {
    window = { start: now, count: 0, alerted: false };
    windows.set(kind, window);
  }
  window.count += 1;
  if (!window.alerted && window.count >= rule.threshold) {
    window.alerted = true;
    void sendAlert(`spike:${kind}`, rule.text);
  }
}

const sentToday = new Set<string>();

/** AI usage today against the daily ceiling: one alert at half, one at 80%, one when it's used up. */
export function noteAiUsage(callsToday: number, dailyLimit: number, day: string): void {
  for (const [share, text] of [
    [1, `The AI has reached today's ceiling of ${dailyLimit} calls: AI features are paused for everyone until midnight.`],
    [0.8, `AI usage today has passed 80% of the daily ceiling (${callsToday} of ${dailyLimit} calls).`],
    [0.5, `AI usage today has passed half of the daily ceiling (${callsToday} of ${dailyLimit} calls). Unusual unless it's a busy day.`],
  ] as const) {
    if (callsToday < dailyLimit * share) continue;
    const key = `${day}:${share}`;
    if (!sentToday.has(key)) {
      if (sentToday.size > 50) sentToday.clear();
      sentToday.add(key);
      void sendAlert(`ai-usage:${key}`, text);
    }
    return; // only the highest level crossed
  }
}

export function resetSpikesForTests(): void {
  windows.clear();
  sentToday.clear();
}
