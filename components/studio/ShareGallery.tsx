import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { daysUntil, formatDay } from "../../lib/dueDate";
import { readApiJson } from "../../lib/clientApi";
import type { AppProjectStatus } from "../../lib/workflowRules";
import { Modal, StudioButton } from "./ui";

type ShareGalleryProps = {
  projectId: string;
  clientName: string;
  status: AppProjectStatus;
  photoCount: number;
  dueDate: string;
  access: { url: string | null; active: boolean };
  onAccessChange: (access: { url: string | null; active: boolean }) => void;
  onShared: () => void;
  onClose: () => void;
};

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** One step to share: publishes a draft gallery and creates its link and 6-digit code. */
export function ShareGallery({ projectId, clientName, status, photoCount, dueDate, access, onAccessChange, onShared, onClose }: ShareGalleryProps) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That didn't work. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const createCode = () =>
    attempt(async () => {
      // The link comes first: sharing tells the client, and that email needs a link to open.
      const data = await readApiJson<{ url: string; code: string }>(
        await send("/api/admin/gallery-access", "POST", { projectId }),
        "Couldn't create a gallery code.",
      );
      if (status === "DRAFT") {
        await readApiJson(await send("/api/admin/project-status", "POST", { projectId, status: "SHARED" }), "Couldn't share this gallery.");
        onShared();
      }
      setCode(data.code);
      onAccessChange({ url: data.url, active: true });
    });

  const turnOff = () =>
    attempt(async () => {
      await readApiJson(await send("/api/admin/gallery-access", "DELETE", { projectId }), "Couldn't turn off the link.");
      setCode(null);
      onAccessChange({ url: access.url, active: false });
      toast.success("The link no longer works.");
    });

  const due = dueDate ? `${dueDate}T12:00:00+02:00` : null;
  const choosing = due && daysUntil(due) >= 0 ? `\n\nPlease choose your photos by ${formatDay(due)}.` : "";

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.");
    }
  };

  return (
    <Modal title={`Share with ${clientName}`} onClose={onClose}>
      {access.active && access.url ? (
        <div className="space-y-5">
          <div>
            <p className="mb-1.5 text-sm font-semibold text-trumi-ink">Link</p>
            <p className="break-all rounded-xl border border-hairline bg-white p-3.5 text-[15px] leading-6 text-trumi-ink">{access.url}</p>
          </div>
          {code ? (
            <>
              <div>
                <p className="mb-1.5 text-sm font-semibold text-trumi-ink">Code</p>
                <p className="rounded-xl border border-hairline bg-white p-3.5 font-mono text-3xl tracking-[0.25em] text-trumi-ink">{code}</p>
                <p className="mt-1.5 text-[13px] leading-5 text-ink-soft">Copy it now. It won't be shown again.</p>
              </div>
              <StudioButton
                look="primary"
                className="w-full"
                onClick={() => copy(`Hi ${clientName}, your photos are ready.\n\nOpen your gallery: ${access.url}\nYour code: ${code}${choosing}`, "Message copied. Paste it into WhatsApp or email.")}
              >
                <Copy size={16} /> Copy message for client
              </StudioButton>
            </>
          ) : (
            <>
              <p className="text-[15px] leading-7 text-ink-soft">The client already has a code. If they lost it, make a new one and the old code stops working.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <StudioButton onClick={() => copy(access.url as string, "Link copied.")}>
                  <Copy size={16} /> Copy link
                </StudioButton>
                <StudioButton look="ink" onClick={createCode} disabled={busy}>
                  {busy ? "One moment…" : "Make a new code"}
                </StudioButton>
              </div>
            </>
          )}
          <StudioButton look="quiet" className="w-full" onClick={turnOff} disabled={busy}>
            Turn off this link
          </StudioButton>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-[15px] leading-7 text-ink-soft">
            {clientName} opens the gallery with a private link and a 6-digit code. No account or password needed.
            {photoCount === 0 && " There are no photos in it yet, so you may want to upload some first."}
          </p>
          <StudioButton look="primary" className="w-full" onClick={createCode} disabled={busy}>
            {busy ? "Creating…" : "Create link and code"}
          </StudioButton>
        </div>
      )}
    </Modal>
  );
}
