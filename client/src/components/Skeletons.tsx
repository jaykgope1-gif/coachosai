import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/**
 * Loading placeholders shaped like the screen that is on its way, so pages
 * don't jump when the data arrives. Screen readers hear "Loading…" once.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("shimmer rounded-2xl", className)} />;
}

function Loading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  );
}

/** A heading, a few cards: the generic shape of a coach screen. */
export function PageSkeleton() {
  return (
    <Loading className="space-y-4">
      <Skeleton className="h-3 w-10 rounded-full" />
      <Skeleton className="h-9 w-2/3 max-w-md rounded-xl" />
      <Skeleton className="h-40" />
      <Skeleton className="h-64" />
    </Loading>
  );
}

/** Rows of a list (roster, inbox, logs). */
export function ListSkeleton({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <Loading className={cn("space-y-2 p-4", className)}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3 rounded-md" />
            <Skeleton className="h-3 w-2/3 rounded-md" />
          </div>
        </div>
      ))}
    </Loading>
  );
}

/** The phone-first client pages (check-in, training log, program link). */
export function ClientPageSkeleton() {
  return (
    <Loading className="mx-auto min-h-dvh w-full max-w-lg space-y-4 px-5 py-8">
      <Skeleton className="h-8 w-32 rounded-xl" />
      <Skeleton className="h-5 w-40 rounded-md" />
      <Skeleton className="h-8 w-3/4 rounded-xl" />
      <Skeleton className="h-36" />
      <Skeleton className="h-36" />
    </Loading>
  );
}

/** Before we know whether someone is logged in: a blank page with the rail's shape. */
export function FullPageSkeleton() {
  return (
    <Loading className="mx-auto min-h-dvh w-full max-w-[1160px] px-4 pt-8 sm:px-6 lg:pl-[280px]">
      <PageSkeleton />
    </Loading>
  );
}
