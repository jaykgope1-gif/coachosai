import { PHOTO_AGE_TEXT, PHOTO_CONSENT_TEXT, PHOTO_CONSENT_VERSION } from "@shared/coach";
import { Camera, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 10 * 1024 * 1024;
const POSES = [
  { value: "", label: "Not specified" },
  { value: "front", label: "Front" },
  { value: "side", label: "Side" },
  { value: "back", label: "Back" },
  { value: "other", label: "Other" },
];

/**
 * The client's progress-photo upload on their private link. Clients never see
 * their uploaded photos here (only a count), so a leaked link can't show them.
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
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [takenOn, setTakenOn] = useState(today);
  const [pose, setPose] = useState("");
  const [consent, setConsent] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = (chosen: File | undefined) => {
    setError(null);
    if (!chosen) return setFile(null);
    if (!ALLOWED_TYPES.includes(chosen.type)) {
      setFile(null);
      return setError("Please choose a JPEG, PNG or WebP photo.");
    }
    if (chosen.size > MAX_BYTES) {
      setFile(null);
      return setError("Photos must be 10 MB or smaller.");
    }
    setFile(chosen);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || !consent || !adult) return;
    setBusy(true);
    setError(null);
    try {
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
      if (!response.ok) throw new Error(result.error || "We couldn't save that photo. Please try again.");
      toast.success("Photo sent to your coach.");
      setFile(null);
      // Back to today, so the next photo isn't saved under the previous photo's date by mistake.
      setTakenOn(today);
      if (input.current) input.current.value = "";
      onUploaded();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "We couldn't save that photo. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const full = count >= max;

  return (
    <form className="card-surface mt-4 p-4" onSubmit={submit}>
      <div className="flex items-center gap-2">
        <Camera className="h-4 w-4 text-lime" />
        <h2 className="text-sm font-semibold">Progress photos</h2>
      </div>
      <p className="mt-1.5 text-xs text-soft">
        {count === 0 ? "No photos sent yet." : `${count} photo${count === 1 ? "" : "s"} sent to your coach.`} Only your
        coach can see them. To remove one, ask your coach.
      </p>

      {full ? (
        <p className="mt-3 text-sm text-warn">You've reached {max} photos. Ask your coach to remove some first.</p>
      ) : (
        <>
          <label className="mt-3 block">
            <span className="label-caps">Photo</span>
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="field mt-1.5 file:mr-3 file:rounded-lg file:border-0 file:bg-lime file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-lime-foreground"
              onChange={event => choose(event.target.files?.[0])}
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>
              <span className="label-caps">Date taken</span>
              <input type="date" max={today} className="field mt-1.5" value={takenOn} onChange={event => setTakenOn(event.target.value)} required />
            </label>
            <label>
              <span className="label-caps">Pose</span>
              <select className="field mt-1.5" value={pose} onChange={event => setPose(event.target.value)}>
                {POSES.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-3 flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-lime" checked={consent} onChange={event => setConsent(event.target.checked)} />
            <span>{PHOTO_CONSENT_TEXT}</span>
          </label>
          <label className="mt-2 flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-lime" checked={adult} onChange={event => setAdult(event.target.checked)} />
            <span>{PHOTO_AGE_TEXT}</span>
          </label>
          <p className="mt-2 text-[11px] text-soft">
            Location and other hidden details are removed from your photo before it's stored.
          </p>
          {error && (
            <p className="mt-3 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
          )}
          <button
            type="submit"
            disabled={busy || !file || !consent || !adult}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-lime px-4 py-3 text-sm font-semibold text-lime-foreground disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? "Uploading…" : "Upload photo"}
          </button>
        </>
      )}
    </form>
  );
}
