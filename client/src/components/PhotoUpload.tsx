import { PHOTO_AGE_TEXT, PHOTO_CONSENT_TEXT, PHOTO_CONSENT_VERSION } from "@shared/coach";
import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;
const POSES = [
  { pose: "front", label: "Front" },
  { pose: "side", label: "Side" },
  { pose: "back", label: "Back" },
] as const;
type Pose = (typeof POSES)[number]["pose"];

/**
 * The client's progress-photo upload on their private link: one set of front,
 * side and back photos for a date. Clients never see their uploaded photos
 * here (only a count), so a leaked link can't show them.
 */
export function PhotoUpload({
  token,
  today,
  count,
  max,
  onUploaded,
}: {
  token: string;
  today: string;
  count: number;
  max: number;
  onUploaded: () => void;
}) {
  const [files, setFiles] = useState<Partial<Record<Pose, File>>>({});
  const [inputKey, setInputKey] = useState(0);
  const [takenOn, setTakenOn] = useState(today);
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = (pose: Pose, chosen: File | undefined) => {
    setError(null);
    if (chosen && !ALLOWED_TYPES.includes(chosen.type)) return setError("Please choose JPEG, PNG or WebP photos.");
    if (chosen && chosen.size > MAX_BYTES) return setError("Each photo must be 10 MB or smaller.");
    setFiles(current => ({ ...current, [pose]: chosen }));
  };

  const complete = POSES.every(({ pose }) => files[pose]);
  const busy = progress !== null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!complete || !consent || !adult) return;
    setError(null);
    const sent: Pose[] = [];
    try {
      for (const [index, { pose, label }] of POSES.entries()) {
        setProgress(`Uploading ${label.toLowerCase()} (${index + 1} of 3)…`);
        const file = files[pose]!;
        const response = await fetch("/api/photos/upload", {
          method: "POST",
          headers: {
            "Content-Type": file.type,
            "X-Client-Link": token,
            "X-Photo-Date": takenOn,
            "X-Photo-Pose": pose,
            "X-Photo-Consent": PHOTO_CONSENT_VERSION,
            "X-Photo-Adult": "yes",
          },
          body: file,
        });
        const result = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(`${label} photo: ${result.error || "we couldn't save it. Please try again."}`);
        sent.push(pose);
      }
      toast.success("Your 3 photos were sent to your coach.");
      setFiles({});
      setInputKey(key => key + 1);
      setTakenOn(today);
    } catch (failure) {
      // Keep only the photos that still need sending, so the client can retry just those.
      setFiles(current => Object.fromEntries(Object.entries(current).filter(([pose]) => !sent.includes(pose as Pose))));
      setError(failure instanceof Error ? failure.message : "We couldn't save those photos. Please try again.");
    } finally {
      setProgress(null);
      if (sent.length > 0) onUploaded();
    }
  };

  return (
    <form className="card-surface mt-4 p-4" onSubmit={submit}>
      <div className="flex items-center gap-2">
        <Camera className="h-4 w-4 text-lime" />
        <h2 className="text-sm font-semibold">Progress photos</h2>
      </div>
      <p className="mt-1.5 text-xs text-soft">
        Send a set of 3: front, side and back. {count === 0 ? "No photos sent yet." : `${count} photo${count === 1 ? "" : "s"} sent so far.`}{" "}
        Only your coach can see them. To remove one, ask your coach.
      </p>

      {count + 3 > max ? (
        <p className="mt-3 text-sm text-warn">There isn't room for another set of 3. Ask your coach to remove some first.</p>
      ) : (
        <>
          <div className="mt-3 space-y-2.5">
            {POSES.map(({ pose, label }) => (
              <label key={`${pose}-${inputKey}`} className="block">
                <span className="label-caps flex items-center gap-1.5">
                  {label}
                  {files[pose] && <CheckCircle2 className="h-3.5 w-3.5 text-lime" />}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  className="field mt-1.5 file:mr-3 file:rounded-lg file:border-0 file:bg-lime file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-lime-foreground"
                  onChange={event => choose(pose, event.target.files?.[0])}
                />
              </label>
            ))}
          </div>
          <label className="mt-3 block">
            <span className="label-caps">Date taken</span>
            <input type="date" max={today} className="field mt-1.5" value={takenOn} onChange={event => setTakenOn(event.target.value)} required />
          </label>
          <label className="mt-3 flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-lime" checked={consent} onChange={event => setConsent(event.target.checked)} />
            <span>{PHOTO_CONSENT_TEXT}</span>
          </label>
          <label className="mt-2 flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-lime" checked={adult} onChange={event => setAdult(event.target.checked)} />
            <span>{PHOTO_AGE_TEXT}</span>
          </label>
          <p className="mt-2 text-[11px] text-soft">Location and other hidden details are removed from your photos before they're stored.</p>
          {error && <p className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <button
            type="submit"
            disabled={busy || !complete || !consent || !adult}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 py-3 text-sm font-semibold text-lime-foreground disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {progress ?? (complete ? "Upload 3 photos" : "Choose all 3 photos")}
          </button>
        </>
      )}
    </form>
  );
}
