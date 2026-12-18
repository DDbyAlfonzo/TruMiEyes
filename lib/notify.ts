import { isEmailConfigured, sendActivityEmail, studioCopyAddress } from "./email";
import { notificationPath, notificationText, type NotificationType } from "./notifications";
import { prisma } from "./prisma";
import { clientNameOf } from "./shoots";
import { STUDIO_CONTACT_NAME } from "./studio";
import { isGalleryClosed } from "./workflowRules";
import { reportProblem } from "./techAlert";

type Event = {
  type: NotificationType;
  projectId: string;
  detail?: string | null;
  /** Off when the caller sends its own email. */
  email?: boolean;
  /** Email every time, even while an earlier one is unread. */
  repeat?: boolean;
};

const MAX_DETAIL = 160;
const shorten = (text: string) => (text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL - 1).trimEnd()}…` : text);

/**
 * Adds to one person's notifications. More of the same while it's unread raises the count, so ten photos
 * make one notification and one email.
 */
async function add(userId: string, { type, projectId, detail }: Event) {
  const openKey = `${userId}:${type}:${projectId}`;
  const text = detail ? shorten(detail) : null;
  const save = () =>
    prisma.notification.upsert({
      where: { openKey },
      create: { openKey, userId, projectId, type, detail: text },
      update: { count: { increment: 1 }, detail: text, createdAt: new Date() },
      select: { count: true },
    });
  // Two at the same moment can both try to create it; the second try then updates.
  return save().catch(save);
}

const origin = () => process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";

/** Never throws: a notification problem mustn't undo what the person just did. Says whether an email went out. */
async function deliver(to: "studio" | "client", event: Event): Promise<boolean> {
  let emailed = false;
  try {
    const project = await prisma.clientProject.findUnique({
      where: { id: event.projectId },
      select: {
        title: true,
        status: true,
        closesAt: true,
        shareSlug: true,
        accessCodeHash: true,
        client: { select: { id: true, name: true, email: true, active: true, emailAlerts: true } },
      },
    });
    // Clients can't see drafts or closed galleries, so they don't hear about them either.
    if (!project) return false;
    const { client } = project;
    if (to === "client" && (!client?.active || project.status === "DRAFT" || isGalleryClosed(project.closesAt))) return false;

    const people =
      to === "client"
        ? client ? [client] : []
        : await prisma.user.findMany({ where: { role: "ADMIN", active: true }, select: { id: true, email: true, emailAlerts: true } });
    const clientName = clientNameOf(client);

    const path =
      to === "studio"
        ? notificationPath(event, "/admin")
        : project.shareSlug && project.accessCodeHash
          ? `/g/${project.shareSlug}`
          : "/login";
    const email = (address: string) =>
      sendActivityEmail({
        to: address,
        // The count can still grow, so emails about photos a client sent don't give a number.
        heading: event.type === "REQUEST" ? `${clientName} sent you photos` : event.type === "PHOTOS" ? "New photos in your gallery" : notificationText({ type: event.type, count: 1, clientName }, STUDIO_CONTACT_NAME),
        gallery: project.title,
        detail: event.detail ? shorten(event.detail) : null,
        link: `${origin()}${path}`,
        action: "Open gallery",
        footnote: to === "client" && path.startsWith("/g/") ? "You may be asked for the 6-digit code that came with your link." : null,
      });

    // Client activity is emailed to the studio inbox only. Every admin still sees it in the app.
    const inbox = to === "studio" ? studioCopyAddress() : "";
    // Each comment is its own email; everything else is one email while the notification is unread.
    const every = event.repeat || (to === "studio" && event.type === "COMMENT");
    const canEmail = event.email !== false && isEmailConfigured();

    const counts = await Promise.all(
      people.map(async (person) => {
        const { count } = await add(person.id, event);
        if (inbox && person.email.toLowerCase() !== inbox) return count;
        if ((count > 1 && !every) || !canEmail || !person.emailAlerts) return count;
        emailed = (await email(person.email)) || emailed;
        return count;
      }),
    );

    // The studio inbox needn't be an admin account to hear about clients.
    if (inbox && canEmail && !people.some((person) => person.email.toLowerCase() === inbox) && (every || counts.some((count) => count === 1))) {
      emailed = (await email(inbox)) || emailed;
    }
  } catch (error) {
    reportProblem("[notify] Failed", event.type, event.projectId, error);
  }
  return emailed;
}

export const notifyStudio = (event: Event) => deliver("studio", event);
export const notifyClient = (event: Event) => deliver("client", event);
