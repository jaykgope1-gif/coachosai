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

function poseLabel(pose: ProgressPhoto["pose"]): string {
  return pose ? pose[0].toUpperCase() + pose.slice(1) : "No pose";
}

function daysBetween(a: string, b: string): number {
  return Math.round(Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000);
}

/** A private photo: never cached, never sent as a referrer to other sites. */
function PrivateImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return <img src={src} alt={alt} referrerPolicy="no-referrer" draggable={false} className={className} />;
}

/**
 * Coach-only progress photos on the client profile: a date-ordered grid, a
 * full-size view, side-by-side compare, and delete.
 */
export function ProgressPhotos({ clientId }: { clientId: number }) {
  const photosQuery = trpc.photos.list.useQuery(
    { clientId },
    { refetchInterval: REFRESH_LINKS_MS, refetchOnWindowFocus: true }
  );
  const [selected, setSelected] = useState<number[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [comparing, setComparing] = useState(false);

  const deletePhoto = trpc.photos.delete.useMutation({
    onSuccess: (_result, variables) => {
      toast.success("Photo deleted.");
      setViewing(null);
      setSelected(current => current.filter(id => id !== variables.photoId));
      photosQuery.refetch();
    },
    onError: error => toast.error(error.message),
  });

  const photos = photosQuery.data?.photos ?? [];
  const byId = useMemo(() => new Map(photos.map(photo => [photo.id, photo])), [photos]);
  const compared = selected.map(id => byId.get(id)).filter((photo): photo is ProgressPhoto => Boolean(photo));
  const viewed = viewing !== null ? byId.get(viewing) : undefined;

  /** Earliest and latest photo of the most common pose: the usual "before and after". */
  const firstAndLatest = () => {
    const counts = new Map<string, ProgressPhoto[]>();
    for (const photo of photos) counts.set(photo.pose ?? "none", [...(counts.get(photo.pose ?? "none") ?? []), photo]);
    const group = [...counts.values()].sort((a, b) => b.length - a.length)[0] ?? [];
    const sorted = [...group].sort((a, b) => a.takenOn.localeCompare(b.takenOn) || a.uploadedAt.localeCompare(b.uploadedAt));
    if (sorted.length >= 2) {
      setSelected([sorted[0].id, sorted[sorted.length - 1].id]);
      setComparing(true);
    }
  };

  const toggle = (id: number) =>
    setSelected(current => (current.includes(id) ? current.filter(x => x !== id) : [...current.slice(-1), id]));

  const confirmDelete = (photo: ProgressPhoto) => {
    if (window.confirm(`Delete the ${shortDate(photo.takenOn)} photo permanently? This can't be undone.`)) {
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
          {photos.length >= 2 && (
            <button type="button" onClick={firstAndLatest} className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-soft hover:text-foreground">
              First vs latest
            </button>
          )}
          {selected.length === 2 && (
            <button type="button" onClick={() => setComparing(true)} className="flex items-center gap-1.5 rounded-xl bg-lime px-3 py-1.5 text-xs font-semibold text-lime-foreground">
              <Columns2 className="h-3.5 w-3.5" /> Compare selected
            </button>
          )}
        </div>
      </div>

      <div className="border-t border-border px-4 py-4">
        {photosQuery.isLoading ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {[0, 1, 2].map(index => (
              <div key={index} className="shimmer aspect-[3/4] rounded-xl" />
            ))}
          </div>
        ) : photosQuery.error ? (
          <p className="text-sm text-soft">{photosQuery.error.message}</p>
        ) : photos.length === 0 ? (
          <p className="text-sm text-soft">
            {photosQuery.data?.enabled
              ? "No photos yet. Clients upload them from their training log link; only you can see them."
              : "Progress photos are switched off. They'll appear here once they're enabled."}
          </p>
        ) : (
          <>
            <p className="mb-3 text-xs text-soft">
              {photos.length} of {photosQuery.data?.maxPerClient} photos · newest first · tick two to compare
            </p>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos.map(photo => (
                <li key={photo.id} className="relative">
                  <button
                    type="button"
                    onClick={() => setViewing(photo.id)}
                    className={cn(
                      "block w-full overflow-hidden rounded-xl border bg-white/4",
                      selected.includes(photo.id) ? "border-lime ring-2 ring-lime" : "border-border"
                    )}
                    aria-label={`Open the ${shortDate(photo.takenOn)} photo`}
                  >
                    <PrivateImage src={photo.thumbUrl} alt={`Progress photo, ${shortDate(photo.takenOn)}`} className="aspect-[3/4] w-full object-cover" />
                  </button>
                  <label className="absolute top-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/55">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-lime"
                      checked={selected.includes(photo.id)}
                      onChange={() => toggle(photo.id)}
                      aria-label={`Select the ${shortDate(photo.takenOn)} photo to compare`}
                    />
                  </label>
                  <div className="mt-1 text-[11px] leading-tight text-soft">
                    <span className="font-semibold text-foreground">{shortDate(photo.takenOn)}</span> · {poseLabel(photo.pose)}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {viewed && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" onClick={() => setViewing(null)}>
          <div className="max-h-full w-full max-w-3xl" onClick={event => event.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold">
                {shortDate(viewed.takenOn)} · {poseLabel(viewed.pose)}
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

      {comparing && compared.length === 2 && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" onClick={() => setComparing(false)}>
          <div className="w-full max-w-5xl" onClick={event => event.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-semibold">
                Compare · {daysBetween(compared[0].takenOn, compared[1].takenOn)} days apart
              </span>
              <button type="button" onClick={() => setComparing(false)} aria-label="Close" className="rounded-xl border border-border p-1.5 text-soft hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[...compared]
                .sort((a, b) => a.takenOn.localeCompare(b.takenOn))
                .map(photo => (
                  <figure key={photo.id}>
                    <PrivateImage src={photo.url} alt={`Progress photo, ${shortDate(photo.takenOn)}`} className="max-h-[75vh] w-full rounded-xl object-contain" />
                    <figcaption className="mt-1.5 text-center text-xs text-soft">
                      {shortDate(photo.takenOn)} · {poseLabel(photo.pose)}
                    </figcaption>
                  </figure>
                ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
