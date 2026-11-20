import { useCoach } from "@/hooks/useCoach";
import { initials } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { APP_VERSION } from "@shared/const";
import { BrandMark } from "./Brand";
import { LegalLinks } from "./LegalLinks";
import { Activity, FileText, Gauge, History, Inbox, LayoutGrid, LogOut, MessageSquare, ShieldCheck, UserPlus, UserRound, UsersRound, Wand2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

/** Desktop rail. Phones get the same places as a bottom tab bar (TABS). */
const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
  { href: "/program-builder", label: "AI Program Builder", icon: Wand2 },
  { href: "/check-ins", label: "Check-ins", icon: Inbox },
] as const;

const TABS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid, also: ["/clients/"] },
  { href: "/program-builder", label: "Programs", icon: Wand2, also: [] },
  { href: "/check-ins", label: "Check-ins", icon: Inbox, also: [] },
  { href: "/account", label: "Account", icon: UserRound, also: ["/admin/"] },
] as const;

export const ADMIN_NAV = [
  { href: "/admin/activity", label: "Beta activity", icon: Activity },
  { href: "/admin/requests", label: "Access requests", icon: UserPlus },
  { href: "/admin/invites", label: "Beta invites", icon: ShieldCheck },
  { href: "/admin/feedback", label: "Tester feedback", icon: FileText },
  { href: "/admin/coaches", label: "Coaches", icon: UsersRound },
  { href: "/admin/log", label: "Activity log", icon: History },
  { href: "/admin/ai-usage", label: "AI usage", icon: Gauge },
] as const;

const FEEDBACK_EVENT = "coachos:feedback";

/** Opens the feedback form from anywhere inside the app shell (e.g. Account on phones). */
export function openFeedback() {
  window.dispatchEvent(new Event(FEEDBACK_EVENT));
}

function FeedbackDialog() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const send = trpc.feedback.create.useMutation({
    onSuccess: () => {
      setMessage("");
      setRating(null);
      setOpen(false);
      toast.success("Thanks — your feedback was sent.");
    },
    onError: error => toast.error(error.message),
  });

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(FEEDBACK_EVENT, show);
    return () => window.removeEventListener(FEEDBACK_EVENT, show);
  }, []);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
      <form
        onSubmit={event => {
          event.preventDefault();
          if (!message.trim()) return;
          send.mutate({ page: location, message: message.trim(), rating, device: `${APP_VERSION}; ${window.navigator.userAgent}`.slice(0, 400) });
        }}
        className="card-surface w-full max-w-md p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 id="feedback-title" className="font-semibold">Send feedback</h2>
            <p className="mt-1 text-xs text-soft">On {location}</p>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close feedback" className="tap flex items-center justify-center rounded-full text-soft hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-soft">
          <span>How useful was this?</span>
          {[1, 2, 3, 4, 5].map(value => (
            <button
              key={value}
              type="button"
              onClick={() => setRating(value)}
              aria-pressed={rating === value}
              className={cn("tap h-9 w-9 rounded-full border text-sm font-semibold", rating === value ? "border-lime bg-lime text-lime-foreground" : "border-border text-soft")}
            >
              {value}
            </button>
          ))}
        </div>
        <textarea className="field mt-4 min-h-28" value={message} onChange={event => setMessage(event.target.value)} placeholder="What worked, broke, or felt unclear?" maxLength={5000} required />
        <button type="submit" disabled={send.isPending || !message.trim()} className="tap mt-3 w-full rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground disabled:opacity-60">
          {send.isPending ? "Sending…" : "Send feedback"}
        </button>
      </form>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { coach, logout } = useCoach();
  const [location] = useLocation();
  const clientsQuery = trpc.clients.list.useQuery(undefined, { enabled: Boolean(coach) });
  const unread = (clientsQuery.data ?? []).reduce((total, client) => total + client.unreadCheckIns, 0);
  const isActive = (href: string, also: readonly string[] = []) =>
    location.startsWith(href) || also.some(prefix => location.startsWith(prefix));

  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop rail */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-border bg-[#0E1526] px-4 py-5 lg:flex">
        <Link href="/dashboard" className="px-2" aria-label="CoachOS AI dashboard">
          <BrandMark />
        </Link>
        <div className="pulse-rule mt-5 ml-2" />
        <nav className="mt-5 flex flex-1 flex-col gap-1" aria-label="Main">
          {NAV.map(item => {
            const active = isActive(item.href, item.href === "/dashboard" ? ["/clients/"] : []);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                  active ? "bg-lime-soft text-lime" : "text-soft hover:bg-white/5 hover:text-foreground"
                )}
              >
                <Icon className="h-4.5 w-4.5" />
                <span className="flex-1">{item.label}</span>
                {item.href === "/check-ins" && unread > 0 && (
                  <span className="tnum rounded-full bg-danger px-1.5 py-0.5 text-xs font-bold text-lime-foreground" aria-label={`${unread} unread`}>
                    {unread}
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
                  <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium", active ? "bg-lime-soft text-lime" : "text-soft hover:bg-white/5 hover:text-foreground")}>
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
              <span className="block truncate text-xs text-soft">{coach?.email}</span>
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
          <button type="button" onClick={openFeedback} className="mt-2 flex w-full items-center justify-center gap-1.5 text-xs font-semibold text-soft transition-colors hover:text-lime">
            <MessageSquare className="h-3 w-3" /> Send feedback
          </button>
          <Link href="/account" className="mt-1.5 block text-center text-xs font-semibold text-soft transition-colors hover:text-lime">
            Account settings
          </Link>
        </div>
        <LegalLinks className="mt-3" />
      </aside>

      {/* Phone header: brand and feedback; everything else is in the tab bar. */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border bg-[#0B1020]/92 px-4 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <Link href="/dashboard" className="flex min-h-14 items-center" aria-label="CoachOS AI dashboard">
          <BrandMark compact />
        </Link>
        <button
          type="button"
          onClick={openFeedback}
          className="tap flex items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-lime"
        >
          <MessageSquare className="h-4 w-4" /> Feedback
        </button>
      </header>

      <main className="lg:pl-[248px]">
        <div className="pb-tabbar mx-auto w-full max-w-[1160px] px-4 pt-5 sm:px-6 lg:px-8 lg:pt-10 lg:pb-14">
          {children}
          <LegalLinks className="mt-10 lg:hidden" />
        </div>
      </main>

      {/* Phone tab bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-[#0E1526]/97 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {TABS.map(item => {
          const active = isActive(item.href, item.also);
          const Icon = item.icon;
          const badge = item.href === "/check-ins" && unread > 0 ? unread : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              aria-label={badge ? `${item.label}, ${badge} unread` : item.label}
              className={cn(
                "relative flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-xs font-semibold transition-colors",
                active ? "text-lime" : "text-soft"
              )}
            >
              {active && <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-lime" aria-hidden="true" />}
              <span className="relative">
                <Icon className="h-5 w-5" />
                {badge > 0 && (
                  <span className="tnum absolute -top-1.5 -right-3 min-w-5 rounded-full bg-danger px-1 text-center text-xs leading-5 font-bold text-lime-foreground" aria-hidden="true">
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <FeedbackDialog />
    </div>
  );
}
