import { useCoach } from "@/hooks/useCoach";
import { trpc } from "@/lib/trpc";
import { MIN_PASSWORD_LENGTH } from "@shared/const";
import { AlertTriangle, Download, ImageUp, KeyRound, Loader2, MonitorSmartphone, UserRound } from "lucide-react";
import { initials } from "@/lib/format";
import { useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const change = trpc.account.changePassword.useMutation({
    onSuccess: () => {
      toast.success("Password changed. Your other devices have been signed out.");
      setCurrent("");
      setNext("");
      setRepeat("");
    },
    onError: error => toast.error(error.message),
  });
  const mismatch = repeat.length > 0 && next !== repeat;

  return (
    <section className="card-surface animate-rise p-5">
      <div className="flex items-center gap-2">
        <KeyRound className="h-4 w-4 text-soft" />
        <h2 className="text-sm font-semibold">Change password</h2>
      </div>
      <p className="mt-1.5 text-xs text-soft">
        Use this after a founder reset too. Changing your password signs out your other devices.
      </p>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-3"
        onSubmit={event => {
          event.preventDefault();
          if (!mismatch) change.mutate({ currentPassword: current, newPassword: next });
        }}
      >
        <label>
          <span className="label-caps">Current password</span>
          <input type="password" autoComplete="current-password" className="field mt-1.5" value={current} onChange={event => setCurrent(event.target.value)} required />
        </label>
        <label>
          <span className="label-caps">New password</span>
          <input type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} className="field mt-1.5" placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} value={next} onChange={event => setNext(event.target.value)} required />
        </label>
        <label>
          <span className="label-caps">New password again</span>
          <input type="password" autoComplete="new-password" className="field mt-1.5" value={repeat} onChange={event => setRepeat(event.target.value)} required />
        </label>
        {mismatch && <p className="text-xs text-danger sm:col-span-3">The new passwords don't match.</p>}
        <div className="sm:col-span-3">
          <button type="submit" disabled={change.isPending || mismatch || !current || !next} className="rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-lime-foreground disabled:opacity-50">
            {change.isPending ? "Saving…" : "Change password"}
          </button>
        </div>
      </form>
    </section>
  );
}

function LogoutEverywhere() {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const logout = trpc.account.logoutEverywhere.useMutation({
    onSuccess: async () => {
      toast.success("Signed out on every device.");
      await utils.invalidate();
      navigate("/login", { replace: true });
    },
    onError: error => toast.error(error.message),
  });
  return (
    <section className="card-surface animate-rise p-5">
      <div className="flex items-center gap-2">
        <MonitorSmartphone className="h-4 w-4 text-soft" />
        <h2 className="text-sm font-semibold">Log out of all devices</h2>
      </div>
      <p className="mt-1.5 text-xs text-soft">
        Signs you out everywhere at once, including this browser, for example if you lost a phone or used a shared computer.
      </p>
      <button
        type="button"
        disabled={logout.isPending}
        onClick={() => window.confirm("Sign out on every device, including this one?") && logout.mutate()}
        className="mt-3 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-soft hover:text-foreground disabled:opacity-50"
      >
        {logout.isPending ? "Signing out…" : "Log out of all devices"}
      </button>
    </section>
  );
}

/** The logged-in coach's account settings, including permanent account deletion. */
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const LOGO_MAX_BYTES = 500 * 1024;

/** The logo clients see on their check-in, training log and program pages. */
function CoachLogo({ coachName }: { coachName: string }) {
  const logoQuery = trpc.account.logo.useQuery();
  const utils = trpc.useUtils();
  const [problem, setProblem] = useState<string | null>(null);
  const done = (message: string) => () => {
    setProblem(null);
    void utils.account.logo.invalidate();
    toast.success(message);
  };
  const upload = trpc.account.uploadLogo.useMutation({ onSuccess: done("Logo saved. Your clients see it on their pages."), onError: error => setProblem(error.message) });
  const remove = trpc.account.removeLogo.useMutation({ onSuccess: done("Logo removed."), onError: error => setProblem(error.message) });
  const logo = logoQuery.data?.logo ?? null;

  const choose = (file: File) => {
    if (!LOGO_TYPES.includes(file.type)) return setProblem("Please choose a PNG, JPEG or WebP image.");
    if (file.size > LOGO_MAX_BYTES) return setProblem("That image is over 500 KB. Please choose a smaller one.");
    const reader = new FileReader();
    reader.onload = () => upload.mutate({ dataBase64: String(reader.result).split(",")[1] ?? "" });
    reader.onerror = () => setProblem("Couldn't read that file. Please try another.");
    reader.readAsDataURL(file);
  };

  return (
    <section className="card-surface animate-rise p-5">
      <div className="flex items-center gap-2">
        <ImageUp className="h-4 w-4 text-soft" />
        <h2 className="text-sm font-semibold">Your logo (optional)</h2>
      </div>
      <p className="mt-2 text-sm text-soft">
        Shown with your name on your clients' check-in, training log and program pages. PNG, JPEG or WebP, up to 500 KB; we resize
        it to a small square-ish image.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {logo ? (
          <img src={logo} alt="Your logo" className="h-14 w-14 rounded-xl bg-white/5 object-contain" />
        ) : (
          <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-lime text-base font-bold text-lime-foreground" aria-label="No logo: your initials are shown">
            {initials(coachName)}
          </span>
        )}
        <label className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border px-3.5 text-sm font-semibold text-soft hover:text-foreground">
          {upload.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
          {logo ? "Replace logo" : "Upload logo"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={upload.isPending}
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) choose(file);
              event.target.value = "";
            }}
          />
        </label>
        {logo && (
          <button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className="min-h-11 px-2 text-sm font-semibold text-soft hover:text-danger">
            Remove
          </button>
        )}
      </div>
      {problem && (
        <p className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

export default function Account() {
  const { coach } = useCoach();
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");

  const deleteAccount = trpc.account.delete.useMutation({
    onSuccess: async result => {
      toast.success(`Your account and ${result.clients} client${result.clients === 1 ? "" : "s"} were permanently deleted.`);
      await utils.invalidate();
      navigate("/login", { replace: true });
    },
    onError: error => toast.error(error.message),
  });

  return (
    <div className="space-y-5">
      <header className="animate-rise">
        <div className="pulse-rule mb-4" />
        <h1 className="text-2xl font-semibold sm:text-[28px]">Account settings</h1>
      </header>

      <section className="card-surface animate-rise p-5">
        <div className="flex items-center gap-2">
          <UserRound className="h-4 w-4 text-soft" />
          <h2 className="text-sm font-semibold">Your account</h2>
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="label-caps">Name</dt>
            <dd className="mt-1 text-sm">{coach?.name}</dd>
          </div>
          <div>
            <dt className="label-caps">Email</dt>
            <dd className="mt-1 text-sm">{coach?.email}</dd>
          </div>
        </dl>
      </section>

      <CoachLogo coachName={coach?.name ?? "Coach"} />
      <ChangePassword />
      <LogoutEverywhere />

      <section className="card-surface animate-rise p-5">
        <div className="flex items-center gap-2">
          <Download className="h-4 w-4 text-soft" />
          <h2 className="text-sm font-semibold">Export all your data</h2>
        </div>
        <p className="mt-2 text-sm text-soft">
          Every client, check-in, training log, program, note and weekly action as CSV files in one zip, ready for Excel or Google
          Sheets. Progress photos and private client links aren't included.
        </p>
        <a
          href="/api/export"
          download
          className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-3.5 text-sm font-semibold text-soft hover:text-foreground"
        >
          <Download className="h-4 w-4" /> Download export (.zip)
        </a>
      </section>

      <section className="card-surface animate-rise border-danger/40 p-5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-danger" />
          <h2 className="text-sm font-semibold text-danger">Delete my coach account</h2>
        </div>
        <p className="mt-2 text-sm text-soft">
          This permanently deletes your account and <strong className="text-foreground">everything in it</strong>: every client, their
          check-ins, programs, notes, training logs and progress photos, and any feedback you sent. It can't be undone, and your
          clients' links stop working at once.
        </p>
        {coach?.isAdmin && (
          <p className="mt-2 rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
            You are the admin. After deleting this account nobody can manage invites until another account is made admin.
          </p>
        )}

        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-4 rounded-xl border border-danger/50 px-4 py-2 text-sm font-semibold text-danger hover:bg-danger/10"
          >
            Delete my account…
          </button>
        ) : (
          <form
            className="mt-4 space-y-3"
            onSubmit={event => {
              event.preventDefault();
              deleteAccount.mutate({ password, confirmText });
            }}
          >
            <label className="block">
              <span className="label-caps">Your password</span>
              <input type="password" autoComplete="current-password" className="field mt-1.5" value={password} onChange={event => setPassword(event.target.value)} required />
            </label>
            <label className="block">
              <span className="label-caps">Type DELETE to confirm</span>
              <input className="field mt-1.5" autoComplete="off" value={confirmText} onChange={event => setConfirmText(event.target.value)} required />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => { setConfirming(false); setPassword(""); setConfirmText(""); }} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-soft">
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleteAccount.isPending || confirmText !== "DELETE" || !password}
                className="flex items-center gap-2 rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {deleteAccount.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Permanently delete everything
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
