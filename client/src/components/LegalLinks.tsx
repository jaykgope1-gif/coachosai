import { Link } from "wouter";

/** Terms, Privacy and Support links for page footers. */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-soft ${className}`} aria-label="Legal and support">
      <Link href="/terms" className="hover:text-foreground">
        Terms
      </Link>
      <span aria-hidden="true">·</span>
      <Link href="/privacy" className="hover:text-foreground">
        Privacy
      </Link>
      <span aria-hidden="true">·</span>
      <Link href="/support" className="hover:text-foreground">
        Support
      </Link>
    </nav>
  );
}
