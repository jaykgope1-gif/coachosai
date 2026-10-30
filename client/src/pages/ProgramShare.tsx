import { trpc } from "@/lib/trpc";
import { useLocation } from "wouter";

export default function ProgramShare({ token }: { token: string }) {
  const [, navigate] = useLocation();
  const query = trpc.publicPrograms.get.useQuery({ token }, { enabled: Boolean(token) });

  if (query.isLoading) return <div className="flex min-h-dvh items-center justify-center text-soft">Loading program…</div>;
  if (query.error || !query.data) return <div className="mx-auto flex min-h-dvh max-w-xl items-center px-5"><div className="card-surface w-full p-6"><h1 className="text-xl font-semibold">Program link unavailable</h1><p className="mt-2 text-sm text-soft">{query.error?.message ?? "Ask your coach for a new link."}</p></div></div>;

  const program = query.data;
  return (
    <main className="program-share mx-auto min-h-dvh max-w-3xl px-5 py-8 sm:px-8">
      <header className="flex items-center justify-between gap-4 border-b border-border pb-5">
        <button type="button" onClick={() => navigate("/login")} className="text-left"><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-lime text-lime-foreground">↗</span><span className="text-sm font-semibold">CoachOS <span className="font-normal text-soft">AI</span></span></div></button>
        <button type="button" onClick={() => window.print()} className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-soft hover:text-foreground">Print program</button>
      </header>
      <section className="py-10">
        <p className="label-caps text-lime">Your weekly program</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{program.title}</h1>
        <p className="mt-2 text-sm text-soft">For {program.clientName} · prepared by {program.coachName}</p>
        {program.clientGoal && <p className="mt-5 rounded-xl bg-white/4 px-4 py-3 text-sm text-soft-light">Goal: <span className="font-semibold text-foreground">{program.clientGoal}</span></p>}
        {program.summary && <p className="mt-5 max-w-2xl text-base leading-relaxed text-soft-light">{program.summary}</p>}
      </section>
      <section className="space-y-4">
        {program.days.map(day => <article key={day.id} className="card-surface overflow-hidden"><div className="border-b border-border px-4 py-4"><p className="label-caps text-lime">{day.day}</p><h2 className="mt-1 text-lg font-semibold">{day.focus}</h2></div><div className="divide-y divide-border">{day.exercises.map(exercise => <div key={exercise.id} className="flex items-start gap-4 px-4 py-3.5"><div className="min-w-0 flex-1"><p className="font-medium">{exercise.name}</p>{exercise.notes && <p className="mt-0.5 text-xs text-soft">{exercise.notes}</p>}</div><p className="tnum shrink-0 text-sm font-semibold">{exercise.sets} × {exercise.reps}</p></div>)}</div></article>)}
      </section>
      {program.coachNotes && <aside className="mt-5 rounded-xl border border-warn/30 bg-warn/8 px-4 py-3 text-sm text-soft-light"><strong className="text-warn">Coach note:</strong> {program.coachNotes}</aside>}
      <footer className="py-8 text-center text-xs text-soft">CoachOS AI (Beta) · Your coach has the final say on this draft.</footer>
    </main>
  );
}
