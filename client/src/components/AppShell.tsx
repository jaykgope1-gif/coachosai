import { useCoach } from "@/hooks/useCoach";
import { initials } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { APP_VERSION } from "@shared/const";
import { LegalLinks } from "./LegalLinks";
import { CalendarCheck, FileText, Mail, Gauge, Inbox, LayoutGrid, LogOut, MessageSquare, ShieldCheck, UsersRound, Wand2, X } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "wouter";

/** The wordmark: a lime pulse glyph riding a rounded tile. */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-[11px] bg-lime">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" aria-hidden="true">
          <path
            d="M2 12h4l2.2-5.5L12 18l2.4-8 1.8 2h4.2"
            fill="none"
            stroke="#0B1020"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="flex items-baseline gap-1.5">
        <span className="text-[17px] font-semibold tracking-tight text-foreground">
          CoachOS
        </span>
        <span className="text-[13px] font-medium text-soft">AI</span>
        {!compact && (
          <span className="rounded-full border border-lime/35 px-1.5 py-px text-[10px] font-semibold tracking-wide text-lime">
            BETA
          </span>
        )}
      </span>
    </span>
  );
}

const NAV = [
  { href: "/this-week", label: "This week", short: "This week", icon: CalendarCheck },
  { href: "/dashboard", label: "Clients", short: "Clients", icon: LayoutGrid },
  { href: "/program-builder", label: "AI Program Builder", short: "Programs", icon: Wand2 },
  { href: "/check-ins", label: "Check-ins", short: "Check-ins", icon: Inbox },
] as const;

const ADMIN_NAV = [
  { href: "/admin/invites", label: "Beta invites", icon: ShieldCheck },
  { href: "/admin/signups", label: "Beta sign-ups", icon: Mail },
  { href: "/admin/feedback", label: "Tester feedback", icon: FileText },
  { href: "/admin/coaches", label: "Coaches", icon: UsersRound },
  { href: "/admin/ai-usage", label: "AI usage", icon: Gauge },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { coach, logout } = useCoach();
  const [location] = useLocation();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [feedbackRating, setFeedbackRating] = useState<number | null>(null);
  const clientsQuery = trpc.clients.list.useQuery(undefined, { enabled: Boolean(coach) });
  const unread = (clientsQuery.data ?? []).reduce(
    (total, client) => total + client.unreadCheckIns,
    0
  );
  const weekQuery = trpc.attention.week.useQuery(undefined, { enabled: Boolean(coach) });
  const needYou = (weekQuery.data?.open ?? []).filter(item => item.tier !== "if_time").length;
  const feedbackMutation = trpc.feedback.create.useMutation({
    onSuccess: () => {
      setFeedbackMessage("");
      setFeedbackRating(null);
      setFeedbackOpen(false);
    },
  });

  const submitFeedback = (event: React.FormEvent) => {
    event.preventDefault();
    if (!feedbackMessage.trim()) return;
    feedbackMutation.mutate({
      page: location,
      message: feedbackMessage.trim(),
      rating: feedbackRating,
      device: `${APP_VERSION}; ${window.navigator.userAgent}`.slice(0, 400),
    });
  };

  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop rail */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border bg-[#0E1526] px-4 py-5 lg:flex">
        <Link href="/this-week" className="px-2">
          <BrandMark />
        </Link>
        <div className="pulse-rule mt-5 ml-2" />
        <nav className="mt-5 flex flex-1 flex-col gap-1">
          {NAV.map(item => {
            const active = location.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-lime-soft text-lime"
                    : "text-soft hover:bg-white/5 hover:text-foreground"
                )}
              >
                <Icon className="h-4.5 w-4.5" />
                <span className="flex-1">{item.label}</span>
                {item.href === "/check-ins" && unread > 0 && (
                  <span className="tnum rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unread}
                  </span>
                )}
                {item.href === "/this-week" && needYou > 0 && (
                  <span className="tnum rounded-full bg-warn px-1.5 py-0.5 text-[10px] font-bold text-slate-ink" aria-label={`${needYou} to review`}>
                    {needYou}
                  </span>
                )}
              </Link>
            );
          })}
          {coach?.isAdmin && (
            <div className="mt-5 border-t border-border pt-4">
              <div className="label-caps mb-2 px-3">Admin</div>
              {ADMIN_NAV.map(item => {
                const active = location.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link key={item.href} href={item.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium", active ? "bg-lime-soft text-lime" : "text-soft hover:bg-white/5 hover:text-foreground")}>
                    <Icon className="h-4.5 w-4.5" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          )}
        </nav>
        <div className="rounded-xl border border-border bg-white/4 p-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
              {initials(coach?.name ?? "Coach")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{coach?.name}</span>
              <span className="block truncate text-[11px] text-soft">{coach?.email}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-soft transition-colors hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
          <button type="button" onClick={() => setFeedbackOpen(true)} className="mt-2 flex w-full items-center justify-center gap-1.5 text-[11px] font-semibold text-soft transition-colors hover:text-lime">
            <MessageSquare className="h-3 w-3" /> Send feedback
          </button>
          <Link href="/account" className="mt-1.5 block text-center text-[11px] font-semibold text-soft transition-colors hover:text-lime">
            Account settings
          </Link>
        </div>
        <LegalLinks className="mt-3" />
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-[#0B1020]/92 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/this-week" className="tap">
          <BrandMark compact />
        </Link>
        <div className="flex items-center gap-1">
          {/* In the header, not floating: a floating button covered controls near the bottom of the screen. */}
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            aria-label="Send feedback"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-lime"
          >
            <MessageSquare className="h-4 w-4" />
          </button>
          <Link href="/account" aria-label="Account settings" className="tap justify-center rounded-xl px-2 text-xs font-semibold text-soft">
            Account
          </Link>
          {coach?.isAdmin && (
            <Link href="/admin/invites" aria-label="Admin" className="tap justify-center rounded-xl text-soft">
              <ShieldCheck className="h-4 w-4" />
            </Link>
          )}
          <button
            type="button"
            onClick={logout}
            aria-label="Log out"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-border text-soft"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="lg:pl-[248px]">
        <div className="mx-auto w-full max-w-[1160px] px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-10 lg:pb-14">
          {children}
          <LegalLinks className="mt-10 lg:hidden" />
        </div>
      </main>

      {/* Mobile bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-[#0E1526]/97 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.map(item => {
          const active = location.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition-colors",
                active ? "text-lime" : "text-soft"
              )}
            >
              <Icon className="h-5 w-5" />
              {item.short}
              {item.href === "/check-ins" && unread > 0 && (
                <span className="absolute top-1.5 right-[26%] h-1.5 w-1.5 rounded-full bg-danger" />
              )}
              {item.href === "/this-week" && needYou > 0 && (
                <span className="absolute top-1.5 right-[26%] h-1.5 w-1.5 rounded-full bg-warn" />
              )}
            </Link>
          );
        })}
      </nav>


      {feedbackOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <form onSubmit={submitFeedback} className="card-surface w-full max-w-md p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div><h2 className="font-semibold">Send feedback</h2><p className="mt-1 text-xs text-soft">On {location}</p></div>
              <button type="button" onClick={() => setFeedbackOpen(false)} aria-label="Close feedback"><X className="h-4 w-4 text-soft" /></button>
            </div>
            <div className="mt-4 flex items-center gap-2 text-xs text-soft">
              <span>How useful was this?</span>
              {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" onClick={() => setFeedbackRating(value)} className={cn("h-8 w-8 rounded-full border text-xs font-semibold", feedbackRating === value ? "border-lime bg-lime text-lime-foreground" : "border-border text-soft")}>{value}</button>)}
            </div>
            <textarea className="field mt-4 min-h-28" value={feedbackMessage} onChange={event => setFeedbackMessage(event.target.value)} placeholder="What worked, broke, or felt unclear?" maxLength={5000} required />
            <button type="submit" disabled={feedbackMutation.isPending || !feedbackMessage.trim()} className="mt-3 w-full rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground disabled:opacity-60">{feedbackMutation.isPending ? "Sending…" : "Send feedback"}</button>
          </form>
        </div>
      )}
    </div>
  );
}
