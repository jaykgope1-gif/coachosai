import { shortDate } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import type { ProgressPhoto } from "@shared/coach";
import { Camera, Columns2, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
// Viewers render on document.body: the card's entry animation (a CSS transform)
// would otherwise trap these full-screen layers inside the card.
import { createPortal } from "react-dom";
import { toast } from "sonner";

/** Photo links expire after 5 minutes; fetch fresh ones a little before that. */
const REFRESH_LINKS_MS = 4 * 60 * 1000;
const POSES = ["front", "side", "back"] as const;
type Pose = (typeof POSES)[number];
const POSE_LABEL: Record<Pose, string> = { front: "Front", side: "Side", back: "Back" };

/** One date's photos, newest upload per pose. */
type PhotoSet = { takenOn: string } & Partial<Record<Pose, ProgressPhoto>>;

function groupIntoSets(photos: ProgressPhoto[]): PhotoSet[] {
  const sets = new Map<string, PhotoSet>();
  // Photos arrive newest first, so the first one seen per pose and date is the latest upload.
  for (const photo of photos) {
    const pose = photo.pose as Pose;
    if (!POSES.includes(pose)) continue;
    const set = sets.get(photo.takenOn) ?? { takenOn: photo.takenOn };
    if (!set[pose]) set[pose] = photo;
    sets.set(photo.takenOn, set);
  }
  return [...sets.values()].sort((a, b) => b.takenOn.localeCompare(a.takenOn));
}

function daysBetween(a: string, b: string): number {
  return Math.round(Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000);
}

/** A private photo: never cached, never sent as a referrer to other sites. */
function PrivateImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return <img src={src} alt={alt} referrerPolicy="no-referrer" draggable={false} className={className} />;
}

function Missing({ label }: { label: string }) {
  return (
    <div className="flex aspect-[3/4] w-full items-center justify-center rounded-xl border border-dashed border-border text-[11px] text-soft">
      No {label.toLowerCase()}
    </div>
  );
}

/**
 * Coach-only progress photos on the client profile: one row per date with the
 * front, side and back photos, a full-size view, set-by-set compare, and delete.
 */
export function ProgressPhotos({ clientId }: { clientId: number }) {
  const photosQuery = trpc.photos.list.useQuery(
    { clientId },
    { refetchInterval: REFRESH_LINKS_MS, refetchOnWindowFocus: true }
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [comparing, setComparing] = useState(false);

  const deletePhoto = trpc.photos.delete.useMutation({
    onSuccess: () => {
      toast.success("Photo deleted.");
      setViewing(null);
      photosQuery.refetch();
    },
    onError: error => toast.error(error.message),
  });

  const photos = photosQuery.data?.photos ?? [];
  const sets = useMemo(() => groupIntoSets(photos), [photos]);
  const viewed = viewing !== null ? photos.find(photo => photo.id === viewing) : undefined;
  const compared = sets
    .filter(set => selected.includes(set.takenOn))
    .sort((a, b) => a.takenOn.localeCompare(b.takenOn));

  const toggle = (takenOn: string) =>
    setSelected(current => (current.includes(takenOn) ? current.filter(x => x !== takenOn) : [...current.slice(-1), takenOn]));

  const firstAndLatest = () => {
    setSelected([sets[sets.length - 1].takenOn, sets[0].takenOn]);
    setComparing(true);
  };

  const confirmDelete = (photo: ProgressPhoto) => {
    if (window.confirm(`Delete the ${shortDate(photo.takenOn)} ${photo.pose} photo permanently? This can't be undone.`)) {
      deletePhoto.mutate({ photoId: photo.id });
    }
  };

  return (
    <section className="card-surface animate-rise overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <Camera className="h-4 w-4 text-soft" />
          <h2 className="text-sm font-semibold">Progress photos</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sets.length >= 2 && (
            <button type="button" onClick={firstAndLatest} className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-soft hover:text-foreground">
              First vs latest
            </button>
          )}
          {compared.length === 2 && (
            <button type="button" onClick={() => setComparing(true)} className="flex items-center gap-1.5 rounded-xl bg-lime px-3 py-1.5 text-xs font-semibold text-lime-foreground">
              <Columns2 className="h-3.5 w-3.5" /> Compare selected
            </button>
          )}
        </div>
      </div>

      <div className="border-t border-border px-4 py-4">
        {photosQuery.isLoading ? (
          <div className="shimmer h-40 rounded-xl" />
        ) : photosQuery.error ? (
          <p className="text-sm text-soft">{photosQuery.error.message}</p>
        ) : sets.length === 0 ? (
          <p className="text-sm text-soft">
            {photosQuery.data?.enabled
              ? "No photos yet. Clients send a set of front, side and back photos from their training log link; only you can see them."
              : "Progress photos are switched off. They'll appear here once they're enabled."}
          </p>
        ) : (
          <>
            <p className="mb-3 text-xs text-soft">
              {sets.length} set{sets.length === 1 ? "" : "s"} · newest first · tick two dates to compare
            </p>
            <ul className="space-y-4">
              {sets.map(set => (
                <li key={set.takenOn}>
                  <label className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-lime"
                      checked={selected.includes(set.takenOn)}
                      onChange={() => toggle(set.takenOn)}
                      aria-label={`Select the ${shortDate(set.takenOn)} set to compare`}
                    />
                    {shortDate(set.takenOn)}
                  </label>
                  <div className={cn("grid grid-cols-3 gap-2 rounded-xl p-1", selected.includes(set.takenOn) && "ring-2 ring-lime")}>
                    {POSES.map(pose => {
                      const photo = set[pose];
                      return (
                        <div key={pose}>
                          {photo ? (
                            <button
                              type="button"
                              onClick={() => setViewing(photo.id)}
                              className="block w-full overflow-hidden rounded-xl border border-border bg-white/4"
                              aria-label={`Open the ${shortDate(set.takenOn)} ${pose} photo`}
                            >
                              <PrivateImage src={photo.thumbUrl} alt={`${POSE_LABEL[pose]} photo, ${shortDate(set.takenOn)}`} className="aspect-[3/4] w-full object-cover" />
                            </button>
                          ) : (
                            <Missing label={POSE_LABEL[pose]} />
                          )}
                          <div className="mt-1 text-center text-[11px] text-soft">{POSE_LABEL[pose]}</div>
                        </div>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {viewed &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" onClick={() => setViewing(null)}>
            <div className="max-h-full w-full max-w-3xl" onClick={event => event.stopPropagation()}>
              <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold">
                  {shortDate(viewed.takenOn)} · {POSE_LABEL[viewed.pose as Pose] ?? "Photo"}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={deletePhoto.isPending}
                    onClick={() => confirmDelete(viewed)}
                    className="flex items-center gap-1.5 rounded-xl border border-danger/50 px-3 py-1.5 text-xs font-semibold text-danger disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                  <button type="button" onClick={() => setViewing(null)} aria-label="Close" className="rounded-xl border border-border p-1.5 text-soft hover:text-foreground">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <PrivateImage src={viewed.url} alt={`Progress photo, ${shortDate(viewed.takenOn)}`} className="mx-auto max-h-[80vh] w-auto rounded-xl" />
            </div>
          </div>,
          document.body
        )}

      {comparing &&
        compared.length === 2 &&
        createPortal(
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/90 p-4" role="dialog" aria-modal="true" onClick={() => setComparing(false)}>
            <div className="mx-auto w-full max-w-4xl" onClick={event => event.stopPropagation()}>
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="font-semibold">
                  {shortDate(compared[0].takenOn)} vs {shortDate(compared[1].takenOn)} · {daysBetween(compared[0].takenOn, compared[1].takenOn)} days apart
                </span>
                <button type="button" onClick={() => setComparing(false)} aria-label="Close" className="rounded-xl border border-border p-1.5 text-soft hover:text-foreground">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-4">
                {POSES.map(pose => (
                  <div key={pose}>
                    <div className="label-caps mb-1.5">{POSE_LABEL[pose]}</div>
                    <div className="grid grid-cols-2 gap-3">
                      {compared.map(set => (
                        <figure key={set.takenOn}>
                          {set[pose] ? (
                            <PrivateImage src={set[pose]!.url} alt={`${POSE_LABEL[pose]} photo, ${shortDate(set.takenOn)}`} className="max-h-[70vh] w-full rounded-xl object-contain" />
                          ) : (
                            <Missing label={POSE_LABEL[pose]} />
                          )}
                          <figcaption className="mt-1 text-center text-xs text-soft">{shortDate(set.takenOn)}</figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
