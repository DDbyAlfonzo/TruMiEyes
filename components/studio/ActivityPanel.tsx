import { BookOpen, CalendarClock, CircleCheck, Download, Eye, ImageUp, MessageCircle, PackageCheck, Share2, Trash2, type LucideIcon } from "lucide-react";
import type { ActivityKind, ActivitySummary } from "../../lib/activityFeed";
import { timeAgo } from "../../lib/notifications";
import { Empty } from "./ui";

const ICONS: Record<ActivityKind, LucideIcon> = {
  OPENED: Eye,
  DOWNLOADED: Download,
  DOWNLOADED_ALL: Download,
  SHARED: Share2,
  REMINDED: CalendarClock,
  SHARED_COLLECTION: Share2,
  ALBUM_CHANGES: BookOpen,
  ALBUM_APPROVED: BookOpen,
  SAVED_ALL: PackageCheck,
  PHOTOS_REMOVED: Trash2,
  COMMENTED: MessageCircle,
  SENT_PHOTOS: ImageUp,
  SENT_SELECTION: CircleCheck,
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-ZA", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/** What the client has done in this gallery, newest first. */
export function ActivityPanel({ activity, clientName, pickCount }: { activity: ActivitySummary; clientName: string; pickCount: number }) {
  if (activity.items.length === 0) {
    return <Empty title="Nothing yet" body={`When ${clientName} opens the gallery, saves photos or chooses favourites, it shows up here.`} />;
  }
  const facts = [
    { label: "Last opened", value: activity.lastOpened ? timeAgo(activity.lastOpened) : "Not yet" },
    { label: "Visits", value: String(activity.visits) },
    { label: "Downloads", value: String(activity.downloads) },
    { label: "Picks", value: String(pickCount) },
  ];
  return (
    <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-14">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 self-start lg:grid-cols-1">
        {facts.map((fact) => (
          <div key={fact.label} className="border-t border-hairline pt-3">
            <dt className="text-sm text-ink-soft">{fact.label}</dt>
            <dd className="mt-0.5 font-display text-2xl font-light tabular-nums text-trumi-ink md:text-3xl" suppressHydrationWarning>
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
      <ol className="divide-y divide-hairline border-y border-hairline">
        {activity.items.map((item) => {
          const Icon = ICONS[item.type];
          return (
            <li key={item.id} className="flex gap-4 py-4">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone text-trumi-ink">
                <Icon size={16} />
              </span>
              <div className="min-w-0">
                <p className="break-words text-[15px] leading-6 text-trumi-ink">{item.text}</p>
                {item.detail && <p className="truncate text-sm leading-5 text-ink-soft">{item.detail}</p>}
                <p className="mt-0.5 text-[13px] text-ink-soft">{when(item.at)}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
