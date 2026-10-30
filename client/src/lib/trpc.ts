import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "../../../server/routers";

export const trpc = createTRPCReact<AppRouter>();

/**
 * For pages a coach leaves open (Dashboard, Check-ins): new client check-ins
 * show up within a minute, or at once when the coach returns to the tab.
 * Polling pauses while the tab is hidden and never calls the AI.
 */
export const LIVE_QUERY_OPTIONS = {
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
} as const;
