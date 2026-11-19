import { checkInLinkFor, dueForCheckIn, markReminded, reminderMessage, remindedThisWeek } from "@/lib/clientMessages";
import { initials, relativeDays } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ClientSummary } from "@shared/coach";
import { BellRing, Check, ChevronDown, PartyPopper } from "lucide-react";
import { useState } from "react";
import { SendMessageBox } from "./SendMessageBox";

function ReminderRow({ client, reminded, onSent }: { client: ClientSummary; reminded: boolean; onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const message = reminderMessage({ clientName: client.name, checkInLink: checkInLinkFor(client.checkInToken), firstTime: client.awaitingFirstCheckIn });
  return (
    <li className="border-t border-border px-4 py-3 first:border-t-0">
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-3 text-left">
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold", reminded ? "bg-lime text-lime-foreground" : "bg-secondary")}>
          {reminded ? <Check className="h-4 w-4" aria-label="Reminded" /> : initials(client.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{client.name}</span>
          <span className="block text-sm text-soft">
            {reminded ? "Reminded this week" : client.awaitingFirstCheckIn ? "No check-in yet" : `Last check-in ${relativeDays(client.lastCheckInAt).toLowerCase()}`}
          </span>
        </span>
        <span className={cn("shrink-0 text-sm font-semibold", reminded ? "text-soft" : "text-lime")}>{reminded ? "Send again" : "Remind"}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-soft transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <SendMessageBox
          className="mt-2"
          rows={4}
          initialMessage={message}
          clientName={client.name}
          whatsappNumber={client.whatsappNumber}
          onSent={() => {
            onSent();
            setOpen(false);
          }}
        />
      )}
    </li>
  );
}

/**
 * The Monday round: who hasn't checked in this week, each with a ready
 * reminder for WhatsApp. Ticks are remembered on this device for the week.
 */
export function ReminderRound({ clients }: { clients: ClientSummary[] }) {
  const [open, setOpen] = useState(false);
  const [reminded, setReminded] = useState<Set<number>>(() => remindedThisWeek());
  const real = clients.filter(client => !client.isSample);
  if (real.length === 0) return null;

  const due = dueForCheckIn(real);
  const checkedIn = real.length - due.length;
  const left = due.filter(client => !reminded.has(client.id)).length;

  return (
    <section className="card-surface animate-rise overflow-hidden" aria-labelledby="reminders-title">
      <div className="flex flex-wrap items-center gap-3 px-4 py-4">
        <div className="min-w-0 flex-1">
          <h2 id="reminders-title" className="flex items-center gap-2 text-base font-semibold">
            <BellRing className="h-4 w-4 text-lime" aria-hidden="true" />
            This week's check-ins
          </h2>
          <p className="mt-1 text-sm text-soft">
            {due.length === 0
              ? "Everyone has checked in this week."
              : `${checkedIn} of ${real.length} checked in since Monday${left < due.length ? ` · ${due.length - left} reminded` : ""}.`}
          </p>
        </div>
        {due.length > 0 ? (
          <button
            type="button"
            onClick={() => setOpen(value => !value)}
            aria-expanded={open}
            className={cn(
              "tap flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold max-sm:w-full max-sm:justify-center",
              open ? "border border-border text-soft" : "bg-lime text-lime-foreground"
            )}
          >
            {open ? "Hide" : left > 0 ? `Remind ${left === 1 ? "1 client" : `${left} clients`}` : "See who you reminded"}
          </button>
        ) : (
          <PartyPopper className="h-5 w-5 text-lime" aria-hidden="true" />
        )}
      </div>
      {open && due.length > 0 && (
        <>
          <p className="border-t border-border bg-white/3 px-4 py-2 text-sm text-soft">
            Tap a client to see their reminder, then WhatsApp or copy it. Their check-in link is already in the message.
          </p>
          <ul className="border-t border-border">
            {due.map(client => (
              <ReminderRow key={client.id} client={client} reminded={reminded.has(client.id)} onSent={() => setReminded(new Set(markReminded(client.id)))} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
