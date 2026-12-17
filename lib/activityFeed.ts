export type ActivityKind = "OPENED" | "DOWNLOADED" | "DOWNLOADED_ALL" | "SHARED" | "REMINDED" | "SHARED_COLLECTION" | "ALBUM_CHANGES" | "ALBUM_APPROVED" | "SAVED_ALL" | "PHOTOS_REMOVED" | "COMMENTED" | "SENT_PHOTOS" | "SENT_SELECTION";
export type ActivityEvent = { id: string; type: ActivityKind; detail?: string | null; at: Date };
export type TimelineItem = { id: string; type: ActivityKind; text: string; detail: string | null; at: string };
export type ActivitySummary = { lastOpened: string | null; visits: number; downloads: number; items: TimelineItem[] };

/** Saving twenty photos in one sitting is one line, not twenty. */
const TOGETHER_MS = 60 * 60_000;
const JOINED = new Set<ActivityKind>(["DOWNLOADED", "COMMENTED", "SENT_PHOTOS"]);

const photos = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;

const TEXT: Record<ActivityKind, (who: string, count: number) => string> = {
  OPENED: (who) => `${who} opened the gallery`,
  DOWNLOADED: (who, count) => `${who} saved ${photos(count)}`,
  DOWNLOADED_ALL: (who) => `${who} downloaded a zip of photos`,
  SHARED: (who) => `${who} shared the gallery link`,
  REMINDED: (who) => `${who} was reminded to choose photos`,
  SHARED_COLLECTION: (who) => `${who} shared a collection`,
  ALBUM_CHANGES: (who) => `${who} asked for album changes`,
  ALBUM_APPROVED: (who) => `${who} approved the album`,
  SAVED_ALL: (who) => `${who} has saved every photo`,
  PHOTOS_REMOVED: () => "The photos were removed",
  COMMENTED: (who, count) => `${who} left ${count === 1 ? "a comment" : `${count} comments`}`,
  SENT_PHOTOS: (who, count) => `${who} sent you ${photos(count)}`,
  SENT_SELECTION: (who) => `${who} sent their selection`,
};

/** Any order in, newest first out, with runs of the same small thing joined into one line. */
export function describeActivity(events: ActivityEvent[], who: string): TimelineItem[] {
  const items: (ActivityEvent & { count: number; first: number })[] = [];
  for (const event of [...events].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    const last = items[items.length - 1];
    if (last && JOINED.has(event.type) && last.type === event.type && last.first - event.at.getTime() < TOGETHER_MS) {
      last.count += 1;
      last.first = event.at.getTime();
      last.detail = null;
    } else items.push({ ...event, count: 1, first: event.at.getTime() });
  }
  return items.map(({ id, type, detail, at, count }) => ({ id, type, text: TEXT[type](who, count), detail: detail ?? null, at: at.toISOString() }));
}
