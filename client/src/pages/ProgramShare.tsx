import { LogoMark } from "@/components/Brand";
import { ClientPageHeader } from "@/components/ClientPageHeader";
import { LegalLinks } from "@/components/LegalLinks";
import { ClientPageSkeleton } from "@/components/Skeletons";
import { shortDate } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { CalendarDays, Dumbbell, Printer, Target } from "lucide-react";

/**
 * The read-only program a client gets from their coach: made to feel like a
 * plan written for them, readable on a phone in the gym, and clean on paper.
 */
export default function ProgramShare({ token }: { token: string }) {
  const query = trpc.publicPrograms.get.useQuery({ token }, { enabled: Boolean(token) });

  if (query.isLoading) return <ClientPageSkeleton />;
  if (query.error || !query.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
        <div className="card-surface p-6 text-center">
          <LogoMark className="mx-auto h-10 w-10" />
          <h1 className="mt-5 text-xl font-semibold">This program link isn't active</h1>
          <p className="mt-2 text-base text-soft">{query.error?.message ?? "Ask your coach for a new link."}</p>
        </div>
      </div>
    );
  }

  const program = query.data;
  const exerciseCount = program.days.reduce((total, day) => total + day.exercises.length, 0);
  const coachFirstName = program.coachName.split(" ")[0] || program.coachName;

  return (
    <main className="program-share mx-auto min-h-dvh w-full max-w-2xl px-5 pt-6 pb-10 sm:px-8">
      <div className="flex items-center justify-between gap-3">
        <ClientPageHeader coachName={program.coachName} context="your training program" />
        <button
          type="button"
          onClick={() => window.print()}
          className="tap flex shrink-0 items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-soft hover:text-foreground print:hidden"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Print or save PDF</span>
          <span className="sm:hidden">Print</span>
        </button>
      </div>

      <section className="mt-8">
        <p className="text-sm font-semibold tracking-wide text-lime uppercase">Made for {program.clientFirstName}</p>
        <h1 className="mt-2 text-3xl leading-tight font-semibold sm:text-4xl">{program.title}</h1>
        {program.summary && <p className="mt-3 text-base leading-relaxed text-soft-light">{program.summary}</p>}

        {program.clientGoal && (
          <div className="mt-5 rounded-xl border border-border bg-white/4 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-sm text-soft">
                <Target className="h-4 w-4 text-lime" aria-hidden="true" /> Your goal
              </div>
              <div className="mt-0.5 text-base font-semibold">{program.clientGoal}</div>
          </div>
        )}
        <div className="mt-2 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-border bg-white/4 px-3 py-2.5">
            <div className="flex items-center gap-1 text-sm text-soft">
              <CalendarDays className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" /> Weekly
            </div>
            <div className="mt-0.5 text-base font-semibold">
              {program.days.length} {program.days.length === 1 ? "day" : "days"}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-white/4 px-3 py-2.5">
            <div className="flex items-center gap-1 text-sm text-soft">
              <Dumbbell className="h-4 w-4 shrink-0 text-lime" aria-hidden="true" /> Exercises
            </div>
            <div className="mt-0.5 text-base font-semibold">{exerciseCount}</div>
          </div>
          <div className="rounded-xl border border-border bg-white/4 px-3 py-2.5">
            <div className="text-sm text-soft">Updated</div>
            <div className="mt-0.5 text-base font-semibold">{shortDate(program.updatedAt)}</div>
          </div>
        </div>

        {program.days.length > 1 && (
          <nav aria-label="Training days" className="mt-5 flex flex-wrap gap-2 print:hidden">
            {program.days.map((day, index) => (
              <a
                key={day.id}
                href={`#day-${index + 1}`}
                className="tap inline-flex items-center rounded-full border border-border px-3.5 text-sm font-semibold text-soft-light hover:border-lime/50 hover:text-foreground"
              >
                {day.day}
              </a>
            ))}
          </nav>
        )}
      </section>

      <section className="mt-6 space-y-4">
        {program.days.map((day, dayIndex) => (
          <article key={day.id} id={`day-${dayIndex + 1}`} className="card-surface scroll-mt-4 overflow-hidden">
            <header className="flex items-baseline justify-between gap-3 border-b border-border bg-white/3 px-4 py-3.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-lime">{day.day}</p>
                {day.focus && <h2 className="mt-0.5 text-lg leading-snug font-semibold">{day.focus}</h2>}
              </div>
              <span className="shrink-0 text-sm text-soft">
                {day.exercises.length} {day.exercises.length === 1 ? "exercise" : "exercises"}
              </span>
            </header>
            <ol className="divide-y divide-border">
              {day.exercises.map((exercise, index) => (
                <li key={exercise.id} className="flex items-start gap-3 px-4 py-3.5">
                  <span
                    aria-hidden="true"
                    className="tnum mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lime-soft text-sm font-bold text-lime"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-medium">{exercise.name}</p>
                    {exercise.notes && <p className="mt-0.5 text-sm text-soft">{exercise.notes}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tnum text-base font-semibold">
                      {exercise.sets} × {exercise.reps}
                    </p>
                    <p className="text-xs text-soft">sets × reps</p>
                  </div>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </section>

      <footer className="mt-8 space-y-3 border-t border-border pt-6 text-center">
        <p className="text-base text-soft-light">
          Written for you by {program.coachName}. Questions, pain or a missed week? Message {coachFirstName} before changing anything.
        </p>
        <p className="flex items-center justify-center gap-2 text-sm text-soft">
          <LogoMark className="h-5 w-5" /> Made with CoachOS AI
        </p>
        <LegalLinks className="print:hidden" />
      </footer>
    </main>
  );
}
