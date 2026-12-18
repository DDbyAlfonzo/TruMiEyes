export type NotificationType =
  | "COMMENT"
  | "REQUEST"
  | "SELECTION"
  | "SHARED"
  | "PHOTOS"
  | "REPLY"
  | "CHANGES"
  | "APPROVED"
  | "REQUEST_DONE"
  | "DELIVERED"
  | "REMINDER"
  | "OVERDUE"
  | "CLOSING"
  | "ALBUM_SENT"
  | "ALBUM_CHANGES"
  | "ALBUM_APPROVED"
  | "REMOVING"
  | "SAVED_ALL"
  | "PHOTOS_REMOVED"
  | "DOWNLOADING";

export type NotificationItem = {
  id: string;
  type: NotificationType;
  projectId: string;
  galleryTitle: string;
  clientName: string;
  detail: string | null;
  count: number;
  read: boolean;
  createdAt: string;
};

const photos = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;

/** What the notification says. `studio` is the name clients know the photographer by. */
export function notificationText({ type, count, clientName }: Pick<NotificationItem, "type" | "count" | "clientName">, studio: string) {
  const Studio = studio.charAt(0).toUpperCase() + studio.slice(1);
  switch (type) {
    case "COMMENT":
      return count === 1 ? `${clientName} left a comment` : `${clientName} left ${count} comments`;
    case "REQUEST":
      return `${clientName} sent you ${photos(count)}`;
    case "SELECTION":
      return `${clientName} sent their selection`;
    case "SHARED":
      return "Your gallery is ready";
    case "PHOTOS":
      return `${Studio} added ${photos(count)}`;
    case "REPLY":
      return count === 1 ? `${Studio} replied to your comment` : `${Studio} replied ${count} times`;
    case "CHANGES":
      return `${Studio} asked for a few changes`;
    case "APPROVED":
      return "Your selection was approved";
    case "REQUEST_DONE":
      return count === 1 ? `${Studio} finished your photo` : `${Studio} finished ${photos(count)} you sent`;
    case "DELIVERED":
      return "Your gallery is complete";
    case "REMINDER":
      return "Your photos are waiting for you";
    case "OVERDUE":
      return `${clientName} hasn't sent their selection`;
    case "CLOSING":
      return "Your gallery closes soon";
    case "ALBUM_SENT":
      return "Your album is ready to check";
    case "ALBUM_CHANGES":
      return `${clientName} asked for album changes`;
    case "ALBUM_APPROVED":
      return `${clientName} approved the album`;
    case "REMOVING":
      return "Your photos will be removed soon";
    case "SAVED_ALL":
      return `${clientName} has saved all their photos`;
    case "PHOTOS_REMOVED":
      return `${clientName}'s photos were removed`;
    case "DOWNLOADING":
      return `${clientName} started downloading their photos`;
  }
}

const TAB: Partial<Record<NotificationType, string>> = {
  COMMENT: "comments",
  REQUEST: "requests",
  SELECTION: "picks",
  OVERDUE: "picks",
  ALBUM_CHANGES: "album",
  ALBUM_APPROVED: "album",
  REPLY: "comments",
  REQUEST_DONE: "sent",
  DOWNLOADING: "activity",
};

/** Opens the gallery on the part the notification is about. */
export function notificationPath({ type, projectId }: Pick<NotificationItem, "type" | "projectId">, base: string) {
  if (type === "ALBUM_SENT") return `${base}/projects/${projectId}/album`;
  const tab = TAB[type];
  return `${base}/projects/${projectId}${tab ? `?tab=${tab}` : ""}`;
}

export function timeAgo(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "long", timeZone: "Africa/Johannesburg" });
}
