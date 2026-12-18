import { isEmailConfigured, sendTechEmail } from "./email";

const describe = (value: unknown) => {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

/**
 * Logs a server problem, as console.error did, and emails the technical inbox about it.
 * The first argument names the problem ("[notify] Failed"); the same name emails at most once every 15 minutes.
 * Never throws, and never reports its own failures, so it can't loop.
 */
export function reportProblem(label: string, ...details: unknown[]) {
  console.error(label, ...details);
  if (!isEmailConfigured()) return;
  void (async () => {
    try {
      // Loaded here, so code that only logs never needs the database.
      const { canSendTechAlert } = await import("./attempts");
      if (!(await canSendTechAlert(label))) return;
      // Ids and error messages only: never photos, passwords or what a client wrote.
      const detail = details.map(describe).join("\n").slice(0, 1500);
      await sendTechEmail({ subject: label.replace(/^\[([^\]]+)\]\s*/, "$1: "), detail: detail || "No details." });
    } catch (error) {
      console.error("[tech-alert] Couldn't send", error);
    }
  })();
}
