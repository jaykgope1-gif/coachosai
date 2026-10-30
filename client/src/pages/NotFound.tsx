import { BrandMark } from "@/components/AppShell";
import { Link } from "wouter";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-5">
      <div className="card-surface w-full max-w-md p-6 text-center">
        <div className="flex justify-center">
          <BrandMark compact />
        </div>
        <p className="tnum mt-6 text-4xl font-semibold text-lime">404</p>
        <h1 className="mt-2 text-lg font-semibold">That page isn't part of the beta</h1>
        <p className="mt-2 text-sm text-soft">
          CoachOS AI (Beta) has five screens: login, dashboard, client profile, program builder
          and check-ins. Everything else lives on the roster.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-block rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground"
        >
          Back to the dashboard
        </Link>
      </div>
    </div>
  );
}