import { FormEvent, useId, useState } from "react";
import { EyeOff, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { readApiJson } from "../../lib/clientApi";
import { cn } from "../../lib/utils";
import type { AppProjectStatus } from "../../lib/workflowRules";
import { ShootFields } from "./ShootFields";
import { CloseDateField, PickRulesFields, type PickRulesForm } from "./PickRulesFields";
import { Field, Modal, StudioButton, fieldClass } from "./ui";

/** The date is "2026-12-12", or "" for none. */
type ShootDetails = { shootDate: string; shootType: string | null; location: string | null };

export type GalleryDetails = ShootDetails & {
  title: string;
  description: string | null;
  photoMinimum: number | null;
  photoLimit: number | null;
  /** "2027-01-15", or "" for none. */
  dueDate: string;
  remindClient: boolean;
  /** Last day the client can open it, or "". */
  closeDate: string;
};

const send = (method: string, body: unknown) =>
  fetch("/api/admin/projects", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

type Props = {
  projectId: string;
  details: GalleryDetails;
  clientName: string;
  photoCount: number;
  requestCount: number;
  pickCount: number;
  /** Only what the client has to do, for the setup steps of a draft. */
  rulesOnly?: boolean;
  status: AppProjectStatus;
  onHide: () => void;
  onUndoDelivered: () => void;
  onSaved: (details: GalleryDetails) => void;
  onDeleted: () => void;
  onClose: () => void;
};

export function GallerySettings({ projectId, details, clientName, photoCount, requestCount, pickCount, rulesOnly, status, onHide, onUndoDelivered, onSaved, onDeleted, onClose }: Props) {
  const ids = useId();
  const [title, setTitle] = useState(details.title);
  const [description, setDescription] = useState(details.description || "");
  const [rules, setRules] = useState<PickRulesForm>({
    photoMinimum: String(details.photoMinimum ?? ""),
    photoLimit: String(details.photoLimit ?? ""),
    dueDate: details.dueDate,
    remindClient: details.remindClient,
  });
  const [shoot, setShoot] = useState({ shootDate: details.shootDate, shootType: details.shootType ?? "", location: details.location ?? "" });
  const [closeDate, setCloseDate] = useState(details.closeDate);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const over = Number(rules.photoLimit) > 0 ? pickCount - Number(rules.photoLimit) : 0;
  const tooMany = photoCount > 0 && Number(rules.photoMinimum) > photoCount;

  const attempt = async (event: FormEvent, action: () => Promise<void>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That didn't work. Please try again.");
      setBusy(false);
    }
  };

  const alert = error && (
    <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
      {error}
    </p>
  );

  if (deleting) {
    const things = [`${photoCount} ${photoCount === 1 ? "photo" : "photos"}`, ...(requestCount > 0 ? [`${requestCount} ${clientName} sent`] : [])].join(" and ");
    return (
      <Modal title="Delete this gallery?" onClose={onClose}>
        <form
          className="space-y-5"
          onSubmit={(event) =>
            attempt(event, async () => {
              await readApiJson(await send("DELETE", { projectId, title: typed }), "Couldn't delete this gallery.");
              onDeleted();
            })
          }
        >
          <p className="text-[15px] leading-7 text-ink-soft">
            This deletes {things}, along with every pick, comment and message. Nobody can open it after that. You can't undo this.
          </p>
          <Field label={`Type “${details.title}” to confirm`} value={typed} onChange={(event) => setTyped(event.target.value)} autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} />
          {alert}
          <div className="flex flex-wrap justify-end gap-2">
            <StudioButton onClick={() => setDeleting(false)} disabled={busy}>
              Cancel
            </StudioButton>
            <StudioButton type="submit" look="primary" disabled={busy || typed.trim() !== details.title.trim()}>
              {busy ? "Deleting…" : "Delete gallery"}
            </StudioButton>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal title={rulesOnly ? "Set the rules" : "Edit gallery"} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(event) =>
          attempt(event, async () => {
            const saved = await readApiJson<GalleryDetails>(await send("PATCH", { projectId, title, description, ...shoot, ...rules, closeDate }), "Couldn't save the gallery.");
            onSaved(saved);
            toast.success(rulesOnly ? "Rules saved." : "Gallery saved.");
          })
        }
      >
        {!rulesOnly && (
          <>
            <Field label="Gallery name" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={120} />
            <div>
              <label htmlFor={`${ids}-description`} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
                Welcome message (optional)
              </label>
              <textarea
                id={`${ids}-description`}
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={400}
                className={cn(fieldClass, "resize-none py-3 leading-6")}
              />
            </div>
            <ShootFields value={shoot} onChange={setShoot} />
          </>
        )}
        <PickRulesFields value={rules} onChange={setRules} />
        {tooMany && (
          <p className="rounded-xl bg-stone p-3.5 text-[15px] leading-6 text-trumi-ink">
            There are only {photoCount} photos in this gallery. Upload more, or ask for fewer, so {clientName} can send their selection.
          </p>
        )}
        <CloseDateField value={closeDate} onChange={setCloseDate} />
        {over > 0 && (
          <p className="rounded-xl bg-stone p-3.5 text-[15px] leading-6 text-trumi-ink">
            {clientName} has already picked {pickCount}. They'll need to remove {over} before they can send their selection.
          </p>
        )}
        {alert}
        {!rulesOnly && status !== "DRAFT" && (
          <div className="rounded-xl border border-hairline bg-white p-4 md:p-5">
            <p className="text-sm font-semibold text-trumi-ink">Access</p>
            <p className="mt-1 text-[13px] leading-5 text-ink-soft">
              Hiding the gallery stops {clientName} opening it. Nothing is deleted, and you can show it again from Share.
              {status === "COMPLETED" && " Undoing the delivery also stops any countdown to removing the photos."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <StudioButton onClick={onHide} disabled={busy}>
                <EyeOff size={16} /> Hide from client
              </StudioButton>
              {status === "COMPLETED" && (
                <StudioButton onClick={onUndoDelivered} disabled={busy}>
                  <Undo2 size={16} /> Undo delivered
                </StudioButton>
              )}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-5">
          {rulesOnly ? (
            <StudioButton onClick={onClose}>Cancel</StudioButton>
          ) : (
            <StudioButton look="danger" onClick={() => setDeleting(true)} disabled={busy}>
              <Trash2 size={16} /> Delete gallery
            </StudioButton>
          )}
          <StudioButton type="submit" look="primary" disabled={busy || !title.trim()}>
            {busy ? "Saving…" : "Save changes"}
          </StudioButton>
        </div>
      </form>
    </Modal>
  );
}
