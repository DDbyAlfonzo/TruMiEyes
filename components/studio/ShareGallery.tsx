import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { daysUntil, formatDay } from "../../lib/dueDate";
import { readApiJson } from "../../lib/clientApi";
import type { AppProjectStatus } from "../../lib/workflowRules";
import { ClientPicker, type GalleryClient } from "./ClientPicker";
import { Modal, StudioButton } from "./ui";

type ShareGalleryProps = {
  projectId: string;
  client: GalleryClient | null;
  clients: GalleryClient[];
  /** cleared: picks and notes from the person before were cleared, so the page needs fresh data. */
  onClientChange: (client: GalleryClient, cleared: boolean) => void;
  status: AppProjectStatus;
  photoCount: number;
  dueDate: string;
  access: { url: string | null; active: boolean };
  onAccessChange: (access: { url: string | null; active: boolean }) => void;
  /** What the gallery becomes when the client can open it. */
  openStatus: AppProjectStatus;
  onShared: () => void;
  onClose: () => void;
};

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Asks who it's for if nobody is chosen yet, then one step to share: publishes a draft gallery and creates its link and 6-digit code. */
export function ShareGallery({ projectId, client, clients, onClientChange, status, photoCount, dueDate, access, onAccessChange, openStatus, onShared, onClose }: ShareGalleryProps) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(client === null);
  const clientName = client?.name || client?.email || "the client";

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

  const open = async () => {
    await readApiJson(await send("/api/admin/project-status", "POST", { projectId, status: openStatus }), "Couldn't share this gallery.");
    onShared();
  };

  /** For a gallery that was hidden: the link and code they already have work again. */
  const showAgain = () =>
    attempt(async () => {
      await open();
      toast.success(`${clientName} can open the gallery again.`);
    });

  const createCode = () =>
    attempt(async () => {
      // The link comes first: sharing tells the client, and that email needs a link to open.
      const data = await readApiJson<{ url: string; code: string }>(
        await send("/api/admin/gallery-access", "POST", { projectId }),
        "Couldn't create a gallery code.",
      );
      if (status === "DRAFT") await open();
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
  const pickBy = due && daysUntil(due) >= 0 ? `\n\nPlease choose your photos by ${formatDay(due)}.` : "";

  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.");
    }
  };

  if (choosing) {
    return (
      <Modal title={client ? "Change client" : "Who is this gallery for?"} onClose={onClose}>
        <ClientPicker
          projectId={projectId}
          clients={clients}
          current={client}
          onChosen={(chosen, cleared) => {
            // The old link and code belonged to the person before.
            if (chosen.id !== client?.id) {
              setCode(null);
              onAccessChange({ url: access.url, active: false });
              if (cleared) toast.success(`The gallery is ${chosen.name || chosen.email}'s now. Make their link and code below.`);
            }
            onClientChange(chosen, cleared);
            setChoosing(false);
          }}
          onCancel={client ? () => setChoosing(false) : undefined}
        />
      </Modal>
    );
  }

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
                onClick={() => copy(`Hi ${clientName}, your photos are ready.\n\nOpen your gallery: ${access.url}\nYour code: ${code}${pickBy}`, "Message copied. Paste it into WhatsApp or email.")}
              >
                <Copy size={16} /> Copy message for client
              </StudioButton>
            </>
          ) : (
            <>
              {status === "DRAFT" && (
                <div className="space-y-3 border-b border-hairline pb-5">
                  <p className="text-[15px] leading-7 text-ink-soft">This gallery is hidden. Show it again and the link and code {clientName} already has will work.</p>
                  <StudioButton look="primary" className="w-full" onClick={showAgain} disabled={busy}>
                    {busy ? "One moment…" : "Show it again"}
                  </StudioButton>
                </div>
              )}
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
          <ChangeClient name={clientName} onClick={() => setChoosing(true)} disabled={busy} />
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
          {client && <ChangeClient name={clientName} onClick={() => setChoosing(true)} disabled={busy} />}
        </div>
      )}
    </Modal>
  );
}

/** Who the gallery is for, with a way to give it to someone else. */
function ChangeClient({ name, onClick, disabled }: { name: string; onClick: () => void; disabled: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-hairline pt-4 text-[15px]">
      <span className="min-w-0 truncate text-ink-soft">
        For <span className="font-semibold text-trumi-ink">{name}</span>
      </span>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="shrink-0 rounded-md px-1 py-2 font-semibold text-trumi-ink underline underline-offset-4 hover:text-trumi-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 disabled:opacity-60"
      >
        Change client
      </button>
    </div>
  );
}
