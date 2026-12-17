import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download } from "lucide-react";
import { cn } from "../../lib/utils";
import { BIG_PART, SMALL_PART, createZip, sizeOf, splitIntoParts, uniqueNames, type ZipFile } from "../../lib/zip";
import { Modal, StudioButton } from "../studio/ui";

type Sink = { write: (chunk: BlobPart) => Promise<void>; close: () => Promise<void>; abort: () => Promise<void> };
type SavePicker = (options: { suggestedName: string; types: { description: string; accept: Record<string, string[]> }[] }) => Promise<{ createWritable: () => Promise<Sink> }>;
type PartState = { stage: "ready" } | { stage: "saving"; done: number } | { stage: "saved" } | { stage: "failed"; message: string };

const picker = () => (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
const photoCount = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;
const sizeText = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`);
const TRIES = 3;

async function fetchPhoto(file: ZipFile, signal: AbortSignal) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(file.url, { signal, credentials: "omit" });
      if (!response.ok) throw new Error(String(response.status));
      const bytes = new Uint8Array(await response.arrayBuffer());
      // A photo that was cut short must never count as saved.
      if (file.bytes !== null && bytes.length !== file.bytes) throw new Error("Incomplete");
      return bytes;
    } catch (error) {
      if (signal.aborted || attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

type Props = {
  title: string;
  files: ZipFile[];
  /** Called with the photos in each zip once all of them have arrived. */
  onSaved?: (photoIds: string[]) => void;
  onClose: () => void;
};

/** Saves full-size photos as one zip, or several where the browser has to hold each one in memory. */
export function DownloadSheet({ title, files, onSaved, onClose }: Props) {
  const toDisk = typeof picker() === "function";
  const parts = useMemo(() => {
    const names = uniqueNames(files.map((file) => file.name));
    return splitIntoParts(files.map((file, index) => ({ ...file, name: names[index] })), toDisk ? BIG_PART : SMALL_PART);
  }, [files, toDisk]);
  const [states, setStates] = useState<PartState[]>(() => parts.map(() => ({ stage: "ready" })));
  const stop = useRef<AbortController | null>(null);
  const busy = states.some((state) => state.stage === "saving");
  const finished = states.every((state) => state.stage === "saved");

  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const save = async (index: number) => {
    const part = parts[index];
    const set = (state: PartState) => setStates((prev) => prev.map((item, i) => (i === index ? state : item)));
    const name = `${title.replace(/[^\p{L}\p{N}_-]+/gu, " ").trim() || "Photos"}${parts.length > 1 ? ` ${index + 1} of ${parts.length}` : ""}.zip`;

    let sink: Sink | null = null;
    try {
      // Has to open straight from the tap, before anything is fetched.
      sink = (await (await picker()?.({ suggestedName: name, types: [{ description: "Zip file", accept: { "application/zip": [".zip"] } }] }))?.createWritable()) ?? null;
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      // Some browsers have the picker but block it. The zip is made in memory instead.
    }

    const control = new AbortController();
    stop.current = control;
    const chunks: BlobPart[] = [];
    const write = async (chunk: BlobPart) => void (sink ? await sink.write(chunk) : chunks.push(chunk));
    set({ stage: "saving", done: 0 });
    try {
      const zip = createZip();
      for (const [done, file] of part.entries()) {
        const bytes = await fetchPhoto(file, control.signal);
        await write(zip.add(file.name, bytes) as BlobPart);
        // As a Blob, so the browser can move it out of memory.
        await write(sink ? (bytes as BlobPart) : new Blob([bytes as BlobPart]));
        set({ stage: "saving", done: done + 1 });
      }
      for (const chunk of zip.end()) await write(chunk as BlobPart);
      if (sink) await sink.close();
      else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob(chunks, { type: "application/zip" }));
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5 * 60_000);
      }
      set({ stage: "saved" });
      onSaved?.(part.map((file) => file.id));
    } catch (error) {
      await sink?.abort().catch(() => undefined);
      if (control.signal.aborted) return;
      console.error("[download]", error);
      set({ stage: "failed", message: "Some photos didn't come through. Check your connection and try again." });
    }
  };

  const close = () => {
    if (!busy || window.confirm("Stop downloading? This zip won't be saved.")) onClose();
  };

  return (
    <Modal title={finished ? "Your photos are saved" : "Download your photos"} onClose={close}>
      <p className="text-[15px] leading-7 text-ink-soft">
        {finished
          ? "Open the zip and check that your photos are all there."
          : `${photoCount(files.length)} at full size, ${sizeText(sizeOf(files))} in total. ${parts.length > 1 ? `They come as ${parts.length} zips. Save them one at a time, on Wi-Fi if you can.` : "Use Wi-Fi if you can, and keep this page open until it's done."}`}
      </p>
      <ul className="mt-5 divide-y divide-hairline border-y border-hairline">
        {parts.map((part, index) => {
          const state = states[index];
          const progress = state.stage === "saving" ? Math.round((state.done / part.length) * 100) : 0;
          return (
            <li key={part[0].id} className="py-3.5">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-trumi-ink">{parts.length > 1 ? `Zip ${index + 1} of ${parts.length}` : "All photos"}</p>
                  <p className="text-sm tabular-nums text-ink-soft" aria-live="polite">
                    {state.stage === "saving" ? `${state.done} of ${photoCount(part.length)}` : `${photoCount(part.length)}, ${sizeText(sizeOf(part))}`}
                  </p>
                </div>
                {state.stage === "saved" ? (
                  <span className="inline-flex h-11 items-center gap-2 text-sm font-semibold text-trumi-ink">
                    <Check size={17} /> Saved
                  </span>
                ) : (
                  <StudioButton look={index === states.findIndex((item) => item.stage !== "saved") ? "primary" : "outline"} disabled={busy} onClick={() => save(index)}>
                    <Download size={16} /> {state.stage === "saving" ? "Saving…" : state.stage === "failed" ? "Try again" : "Save"}
                  </StudioButton>
                )}
              </div>
              {state.stage === "saving" && (
                <div role="progressbar" aria-label="Download progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="mt-3 h-1 overflow-hidden rounded-full bg-hairline">
                  <div className={cn("h-full rounded-full bg-trumi-red transition-[width] duration-200")} style={{ width: `${Math.max(2, progress)}%` }} />
                </div>
              )}
              {state.stage === "failed" && (
                <p role="alert" className="mt-2 text-sm leading-6 text-trumi-red-deep">
                  {state.message}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {finished && (
        <div className="mt-6 flex justify-end">
          <StudioButton look="ink" onClick={onClose}>
            Done
          </StudioButton>
        </div>
      )}
    </Modal>
  );
}
