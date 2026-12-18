import { isEmailConfigured, sendRequestChangesEmail } from "./email";
import { notifyClient } from "./notify";
import { reportProblem } from "./techAlert";

type Project = { title: string; shareSlug: string | null; accessCodeHash: string | null; client: { email: string } | null };

/** Tells the client the studio wants changes. Returns a warning when the email copy didn't go out. */
export async function askForChanges({ projectId, project, message }: { projectId: string; project: Project; message: string }) {
  await notifyClient({ type: "CHANGES", projectId, detail: message, email: false });
  if (!project.client) return "This gallery has no client yet.";
  if (!isEmailConfigured()) return "The client will see your message in their gallery. Email isn't set up yet.";
  try {
    const origin = process.env.NEXTAUTH_URL?.replace(/\/$/, "") || "";
    const link = `${origin}${project.shareSlug && project.accessCodeHash ? `/g/${project.shareSlug}` : "/login"}`;
    await sendRequestChangesEmail({ to: project.client.email, projectTitle: project.title, message, link });
    return null;
  } catch (error) {
    reportProblem("[ask-for-changes] Email failed", projectId, error);
    return "The client will see your message in their gallery, but the email couldn't be sent.";
  }
}
