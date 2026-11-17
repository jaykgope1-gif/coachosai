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
          That page doesn't exist, or the link is out of date. If a client sent you here, their
          link may have been replaced: copy a fresh one from their profile.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-lime px-4 text-sm font-semibold text-lime-foreground"
        >
          Go to the start
        </Link>
      </div>
    </div>
  );
}