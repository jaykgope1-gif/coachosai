import { ClientPageHeader, PoweredBy } from "@/components/ClientPageHeader";
import { trpc } from "@/lib/trpc";
import { Loader2, Printer } from "lucide-react";

/** /program/:token: the client's assigned program, read-only and printable. */
export default function ProgramShare({ token }: { token: string }) {
  const query = trpc.publicPrograms.get.useQuery({ token }, { enabled: Boolean(token) });

  if (query.isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Loading program">
        <Loader2 className="h-6 w-6 animate-spin text-lime" />
      </div>
    );
  }
  if (query.error || !query.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-xl items-center px-5">
        <div className="card-surface w-full p-6">
          <h1 className="text-xl font-semibold">Program link unavailable</h1>
          <p className="mt-2 text-sm text-soft">{query.error?.message ?? "Ask your coach for a new link."}</p>
        </div>
      </div>
    );
  }

  const program = query.data;
  return (
    <main className="program-share mx-auto min-h-dvh w-full max-w-3xl px-5 py-6 sm:px-8 sm:py-8">
      <ClientPageHeader coachName={program.coachName} coachLogo={program.coachLogo} label="Your program" className="border-b border-border pb-4">
        <button
          type="button"
          onClick={() => window.print()}
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold text-soft hover:text-foreground print:hidden"
        >
          <Printer className="h-4 w-4" /> Print
        </button>
      </ClientPageHeader>

      <section className="py-7">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight sm:text-4xl">{program.title}</h1>
        <p className="mt-2 text-sm text-soft">
          For {program.clientFirstName} · prepared by {program.coachName}
        </p>
        {program.clientGoal && (
          <p className="mt-4 rounded-xl bg-white/4 px-4 py-3 text-sm text-soft-light">
            Goal: <span className="font-semibold text-foreground">{program.clientGoal}</span>
          </p>
        )}
        {program.summary && <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft-light">{program.summary}</p>}
      </section>

      <section className="space-y-4">
        {program.days.map(day => (
          <article key={day.id} className="card-surface overflow-hidden">
            <div className="border-b border-border px-4 py-3.5">
              <p className="label-caps text-lime">{day.day}</p>
              {day.focus && <h2 className="mt-1 text-lg font-semibold">{day.focus}</h2>}
            </div>
            <ol className="divide-y divide-border">
              {day.exercises.map(exercise => (
                <li key={exercise.id} className="flex items-start gap-4 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{exercise.name}</p>
                    {exercise.notes && <p className="mt-0.5 text-xs text-soft">{exercise.notes}</p>}
                  </div>
                  <p className="tnum shrink-0 text-sm font-semibold">
                    {exercise.sets} × {exercise.reps}
                  </p>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </section>

      <footer className="space-y-1 py-8 text-center">
        <p className="text-xs text-soft">Prepared by {program.coachName}. Ask them before changing anything.</p>
        <PoweredBy />
      </footer>
    </main>
  );
}
