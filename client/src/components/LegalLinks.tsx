import { Link } from "wouter";

/** Terms, Privacy and Support links for page footers. */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <nav className={`flex flex-wrap items-center justify-center gap-x-1 gap-y-0 text-xs text-soft ${className}`} aria-label="Legal and support">
      <Link href="/terms" className="tap inline-flex items-center justify-center px-1 hover:text-foreground">
        Terms
      </Link>
      <span aria-hidden="true">·</span>
      <Link href="/privacy" className="tap inline-flex items-center justify-center px-1 hover:text-foreground">
        Privacy
      </Link>
      <span aria-hidden="true">·</span>
      <Link href="/support" className="tap inline-flex items-center justify-center px-1 hover:text-foreground">
        Support
      </Link>
    </nav>
  );
}
