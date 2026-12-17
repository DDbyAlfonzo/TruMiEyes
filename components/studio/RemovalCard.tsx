import { useId, useState } from "react";
import { CalendarClock, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { readApiJson } from "../../lib/clientApi";
import { toDateInput } from "../../lib/dueDate";
import { REMOVAL_DAYS, waitingFor, type RemovalState } from "../../lib/removal";
import { Confirm, Modal, StudioButton, fieldClass } from "./ui";

type Props = { projectId: string; clientName: string; removal: RemovalState; onChange: (next: RemovalState) => void };

/** For a delivered gallery: when its photos go, what that's waiting for, and how to change it. */
export function RemovalCard({ projectId, clientName, removal, onChange }: Props) {
  const ids = useId();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<"date" | "now" | null>(null);
  const [date, setDate] = useState("");

  const change = async (body: { action: "date"; date: string } | { action: "keep" | "auto" | "now" }, done: string) => {
    setBusy(true);
    try {
      const next = await readApiJson<RemovalState>(
        await fetch("/api/admin/removal", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId, ...body }) }),
        "Couldn't change that. Please try again.",
      );
      setOpen(null);
      toast.success(done);
      onChange(next);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't change that. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const waits = waitingFor(removal, clientName);
  const Icon = removal.removedDay ? Trash2 : removal.keep ? ShieldCheck : CalendarClock;
  const heading = removal.removedDay
    ? `The photos were removed on ${removal.removedDay}`
    : removal.day
      ? `The photos will be removed after ${removal.day}`
      : removal.keep
        ? "You're keeping these photos"
        : `The photos are removed ${REMOVAL_DAYS} days after ${clientName} has saved them all`;
  const body = removal.left > 0
    ? `${removal.left} ${removal.left === 1 ? "file" : "files"} couldn't be deleted yet, so they'll be tried again tomorrow morning. ${clientName} can't open the gallery.`
    : removal.removedDay
      ? "Picks, comments and activity are still here. To open the gallery again, upload the photos, then choose Edit and change the closing date."
    : removal.day
      ? `${clientName} has been told, and gets another reminder 2 days before. Make sure you have your own copies.`
      : removal.keep
        ? "They stay until you set a date or go back to removing them automatically."
        : waits;

  return (
    <section aria-label="Removing photos" className="mt-6 rounded-xl border border-hairline bg-white p-5 md:flex md:items-center md:justify-between md:gap-8">
      <div className="flex min-w-0 gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-stone text-trumi-ink">
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="break-words text-[15px] font-semibold leading-6 text-trumi-ink">{heading}</h2>
          <p className="mt-0.5 text-[15px] leading-6 text-ink-soft">{body}</p>
        </div>
      </div>
      {!removal.removedDay && (
        <div className="mt-4 flex shrink-0 flex-wrap gap-2 md:mt-0 md:justify-end">
          <StudioButton
            disabled={busy}
            onClick={() => {
              setDate(removal.date);
              setOpen("date");
            }}
          >
            {removal.day ? "Change date" : "Set a date"}
          </StudioButton>
          {removal.keep ? (
            <StudioButton disabled={busy} onClick={() => change({ action: "auto" }, "The photos will be removed once they've been saved.")}>
              Remove automatically
            </StudioButton>
          ) : (
            <StudioButton disabled={busy} onClick={() => change({ action: "keep" }, "The photos will stay.")}>
              Keep photos
            </StudioButton>
          )}
          <StudioButton look="danger" disabled={busy} onClick={() => setOpen("now")}>
            Remove now
          </StudioButton>
        </div>
      )}

      {open === "date" && (
        <Modal title="When should the photos be removed?" onClose={() => setOpen(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void change({ action: "date", date }, "Date saved.");
            }}
          >
            <label htmlFor={`${ids}-date`} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
              Last day
            </label>
            <input id={`${ids}-date`} type="date" required min={toDateInput(new Date())} value={date} onChange={(event) => setDate(event.target.value)} className={`${fieldClass} h-12`} />
            <p className="mt-3 text-[15px] leading-6 text-ink-soft">{clientName} is told the new date. The photos are deleted the morning after it.</p>
            <div className="mt-6 flex justify-end gap-2">
              <StudioButton onClick={() => setOpen(null)}>Cancel</StudioButton>
              <StudioButton type="submit" look="primary" disabled={busy || !date}>
                {busy ? "Saving…" : "Save date"}
              </StudioButton>
            </div>
          </form>
        </Modal>
      )}
      {open === "now" && (
        <Confirm
          title="Remove the photos now?"
          body={`Every photo in this gallery is deleted for good, including photos ${clientName} sent you and album pages, and the gallery closes. ${removal.saved < removal.total ? `${clientName} has only saved ${removal.saved} of ${removal.total}. ` : ""}Make sure you have your own copies, because you can't undo this. Picks and comments stay.`}
          action="Remove photos"
          busy={busy}
          onConfirm={() => change({ action: "now" }, "The photos were removed.")}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
