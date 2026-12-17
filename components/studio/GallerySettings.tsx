import { FormEvent, useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { readApiJson } from "../../lib/clientApi";
import { cn } from "../../lib/utils";
import { CloseDateField, PickRulesFields, type PickRulesForm } from "./PickRulesFields";
import { Field, Modal, StudioButton, fieldClass } from "./ui";

export type GalleryDetails = {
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
  onSaved: (details: GalleryDetails) => void;
  onDeleted: () => void;
  onClose: () => void;
};

export function GallerySettings({ projectId, details, clientName, photoCount, requestCount, pickCount, onSaved, onDeleted, onClose }: Props) {
  const ids = useId();
  const [title, setTitle] = useState(details.title);
  const [description, setDescription] = useState(details.description || "");
  const [rules, setRules] = useState<PickRulesForm>({
    photoMinimum: String(details.photoMinimum ?? ""),
    photoLimit: String(details.photoLimit ?? ""),
    dueDate: details.dueDate,
    remindClient: details.remindClient,
  });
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
            This deletes {things}, along with every pick, comment and message. {clientName} loses access straight away. You can't undo this.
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
    <Modal title="Edit gallery" onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(event) =>
          attempt(event, async () => {
            const saved = await readApiJson<GalleryDetails>(await send("PATCH", { projectId, title, description, ...rules, closeDate }), "Couldn't save the gallery.");
            onSaved(saved);
            toast.success("Gallery saved.");
          })
        }
      >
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-5">
          <StudioButton look="danger" onClick={() => setDeleting(true)} disabled={busy}>
            <Trash2 size={16} /> Delete gallery
          </StudioButton>
          <StudioButton type="submit" look="primary" disabled={busy || !title.trim()}>
            {busy ? "Saving…" : "Save changes"}
          </StudioButton>
        </div>
      </form>
    </Modal>
  );
}
