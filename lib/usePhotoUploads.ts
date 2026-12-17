import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_ORIGINAL_MB, checkPhotoFile } from "./uploadRules";
import { uploadPhoto, type PhotoUploadTarget, type UploadResult } from "./uploadClient";

type Stage =
  | { stage: "ready" }
  | { stage: "uploading"; progress: number }
  | { stage: "failed"; message: string };

export type QueuedPhoto = Stage & { id: string; file: File; previewUrl: string };

const PARALLEL = 3;

/**
 * A queue of photos waiting to upload. `run` uploads them a few at a time and calls `save` for each;
 * finished photos leave the queue, failed ones stay with a message so they can be retried.
 */
export function usePhotoUploads(target: PhotoUploadTarget) {
  const { originals } = target;
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [running, setRunning] = useState(false);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  // Remember finished uploads whose save failed, so a retry doesn't send the file twice.
  const stored = useRef(new Map<string, UploadResult>());
  const nextId = useRef(0);

  const patch = (id: string, stage: Stage) =>
    setQueue((prev) => prev.map((item) => (item.id === id ? { id: item.id, file: item.file, previewUrl: item.previewUrl, ...stage } : item)));

  const remove = useCallback((id: string) => {
    setQueue((prev) => {
      const item = prev.find((entry) => entry.id === id);
      if (item) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((entry) => entry.id !== id);
    });
    stored.current.delete(id);
  }, []);

  /** Adds files and returns the new items, plus a message for each file that was turned away. */
  const add = useCallback((files: Iterable<File>) => {
    const added: QueuedPhoto[] = [];
    const rejected: string[] = [];
    for (const file of files) {
      const problem = checkPhotoFile(file, originals ? MAX_ORIGINAL_MB : undefined);
      if (problem) rejected.push(problem);
      else added.push({ id: `q${(nextId.current += 1)}`, file, previewUrl: URL.createObjectURL(file), stage: "ready" });
    }
    if (added.length) setQueue((prev) => [...prev, ...added]);
    return { added, rejected };
  }, [originals]);

  const run = async (save: (photo: UploadResult) => Promise<void>, items = queueRef.current) => {
    const waiting = items.filter((item) => item.stage !== "uploading");
    if (waiting.length === 0) return { saved: 0, failed: 0 };
    setRunning(true);
    let saved = 0;
    let failed = 0;
    const worker = async () => {
      for (let item = waiting.shift(); item; item = waiting.shift()) {
        const { id, file } = item;
        try {
          patch(id, { stage: "uploading", progress: 1 });
          let photo = stored.current.get(id);
          if (!photo) {
            photo = await uploadPhoto(file, target, (progress) => patch(id, { stage: "uploading", progress }));
            stored.current.set(id, photo);
          }
          await save(photo);
          saved += 1;
          remove(id);
        } catch (error) {
          failed += 1;
          patch(id, { stage: "failed", message: error instanceof Error ? error.message : "Couldn't upload this photo." });
        }
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    setRunning(false);
    return { saved, failed };
  };

  // Warn before closing the tab mid-upload.
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  useEffect(() => () => queueRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl)), []);

  return { queue, running, add, remove, run };
}
