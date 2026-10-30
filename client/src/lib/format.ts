import { STATUS_LABEL, type ClientStatus } from "@shared/coach";

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function relativeDays(iso: string | null): string {
  if (!iso) return "Never";
  const days = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24))
  );
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;
}

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}

export function flagLabel(flag: "ok" | "attention"): string {
  return flag === "attention" ? "Needs a look" : "All good";
}

export { STATUS_LABEL };
export type { ClientStatus };