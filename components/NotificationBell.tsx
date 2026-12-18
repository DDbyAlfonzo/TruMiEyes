import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BookOpen, Download, CalendarClock, Check, CircleCheck, Images, MessageCircle, PackageCheck, PencilLine, Printer, Reply, Send, Trash2, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { readApiJson } from "../lib/clientApi";
import { notificationPath, notificationText, timeAgo, type NotificationItem, type NotificationType } from "../lib/notifications";
import { STUDIO_CONTACT_NAME } from "../lib/studio";
import { cn } from "../lib/utils";
import type { NotificationFeed } from "../pages/api/notifications";
import { Switch } from "./studio/ui";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40";
const REFRESH_MS = 60_000;

const ICONS: Record<NotificationType, LucideIcon> = {
  COMMENT: MessageCircle,
  REQUEST: Printer,
  SELECTION: CircleCheck,
  SHARED: Send,
  PHOTOS: Images,
  REPLY: Reply,
  CHANGES: PencilLine,
  APPROVED: CircleCheck,
  REQUEST_DONE: Check,
  DELIVERED: PackageCheck,
  REMINDER: CalendarClock,
  OVERDUE: CalendarClock,
  CLOSING: CalendarClock,
  ALBUM_SENT: BookOpen,
  ALBUM_CHANGES: BookOpen,
  ALBUM_APPROVED: BookOpen,
  REMOVING: CalendarClock,
  SAVED_ALL: PackageCheck,
  PHOTOS_REMOVED: Trash2,
  DOWNLOADING: Download,
};

const send = (method: string, body: unknown, keepalive = false) =>
  fetch("/api/notifications", { method, keepalive, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** The number on the home-screen icon, where the phone supports it. */
const setIconCount = (count: number) => {
  const nav = navigator as Navigator & { setAppBadge?: (count: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  (count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => undefined);
};

/** Bell and notification centre, shared by the studio and the client gallery. `base` is "/admin" for the studio. */
export function NotificationBell({ base = "" }: { base?: string }) {
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const unread = feed?.unread ?? 0;

  const load = useCallback(async () => {
    try {
      const next = await readApiJson<NotificationFeed>(await fetch("/api/notifications", { cache: "no-store" }), "");
      setFeed(next);
      setFailed(false);
    } catch {
      // Keep showing the last list; only say something when there's nothing to show.
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  useEffect(() => {
    if (feed) setIconCount(feed.unread);
  }, [feed]);

  useEffect(() => {
    if (!open) return;
    void load();
    panelRef.current?.focus();
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        setOpen(false);
        buttonRef.current?.focus();
      } else if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open, load]);

  const markAll = async () => {
    const before = feed;
    setFeed((prev) => prev && { ...prev, unread: 0, items: prev.items.map((item) => ({ ...item, read: true })) });
    try {
      await readApiJson(await send("POST", { all: true }), "Couldn't mark these as read.");
    } catch (error) {
      setFeed(before);
      toast.error(error instanceof Error ? error.message : "Couldn't mark these as read.");
    }
  };

  const setEmail = async (emailAlerts: boolean) => {
    setFeed((prev) => prev && { ...prev, emailAlerts });
    try {
      await readApiJson(await send("PATCH", { emailAlerts }), "Couldn't save that.");
    } catch (error) {
      setFeed((prev) => prev && { ...prev, emailAlerts: !emailAlerts });
      toast.error(error instanceof Error ? error.message : "Couldn't save that.");
    }
  };

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        className={cn("relative inline-flex h-11 w-11 items-center justify-center rounded-full text-trumi-ink transition hover:bg-stone", open && "bg-stone", FOCUS)}
      >
        <Bell size={19} />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-paper bg-trumi-red px-1 text-[11px] font-bold leading-none text-white"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="Notifications"
          tabIndex={-1}
          className="fixed inset-x-3 top-[68px] z-50 flex max-h-[calc(100dvh-84px)] flex-col overflow-hidden rounded-2xl border border-hairline bg-white shadow-[0_24px_60px_rgba(35,31,32,0.2)] outline-none animate-tile-in sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:max-h-[min(620px,calc(100dvh-84px))] sm:w-[400px]"
        >
          <div className="flex min-h-[60px] items-center justify-between gap-2 border-b border-hairline py-1 pl-5 pr-2">
            <h2 className="text-base font-semibold text-trumi-ink">Notifications</h2>
            <div className="flex items-center">
              {unread > 0 && (
                <button type="button" onClick={markAll} className={cn("inline-flex h-11 items-center rounded-full px-3 text-sm text-trumi-ink underline underline-offset-4", FOCUS)}>
                  Mark all as read
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications" className={cn("inline-flex h-11 w-11 items-center justify-center rounded-full text-trumi-ink hover:bg-stone sm:hidden", FOCUS)}>
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {!feed ? (
              <p className="px-5 py-12 text-center text-[15px] text-ink-soft">{failed ? "Couldn't load your notifications. Check your connection." : "Loading…"}</p>
            ) : feed.items.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="font-display text-2xl font-light text-trumi-ink">All quiet</p>
                <p className="mt-2 text-[15px] leading-6 text-ink-soft">
                  {base ? "Comments, selections and photos from your clients show up here." : `Replies and updates from ${STUDIO_CONTACT_NAME} show up here.`}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {feed.items.map((item) => (
                  <Row key={item.id} item={item} base={base} />
                ))}
              </ul>
            )}
          </div>

          {feed?.emailReady && (
            <div className="border-t border-hairline px-5 py-2">
              <Switch label="Email me about these too" checked={feed.emailAlerts} onChange={setEmail} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ item, base }: { item: NotificationItem; base: string }) {
  const Icon = ICONS[item.type];
  return (
    <li>
      {/* A full page load on purpose: the gallery may already be open with older content. */}
      <a
        href={notificationPath(item, base)}
        onClick={() => {
          if (!item.read) void send("POST", { id: item.id }, true);
        }}
        className={cn("flex gap-3.5 px-5 py-4 transition hover:bg-paper focus-visible:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-trumi-red/40", !item.read && "bg-[#FDF4F4]")}
      >
        <span className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full", item.read ? "bg-stone text-trumi-ink" : "bg-trumi-red text-white")}>
          <Icon size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block break-words text-[15px] leading-6 text-trumi-ink", !item.read && "font-semibold")}>
            {notificationText(item, STUDIO_CONTACT_NAME)}
            {!item.read && <span className="sr-only"> (unread)</span>}
          </span>
          {item.detail && <span className="mt-0.5 line-clamp-2 break-words text-sm leading-5 text-trumi-ink">“{item.detail}”</span>}
          <span className="mt-1 block truncate text-[13px] text-ink-soft">
            {item.galleryTitle} · {timeAgo(item.createdAt)}
          </span>
        </span>
      </a>
    </li>
  );
}
