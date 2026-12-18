import { FormEvent, useId, useState } from "react";
import { AlertTriangle, UserPlus } from "lucide-react";
import { readApiJson } from "../../lib/clientApi";
import { cn } from "../../lib/utils";
import { Field, StudioButton, fieldClass } from "./ui";

export type GalleryClient = { id: string; name: string | null; email: string };

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** More than this many and a search box appears. */
const SEARCH_FROM = 7;

type Left = { favourites: number; labels: number; notes: number; collections: number; selections: number; sent: number };

type Props = {
  projectId: string;
  clients: GalleryClient[];
  current: GalleryClient | null;
  /** cleared: what the person before left in the gallery was cleared. */
  onChosen: (client: GalleryClient, cleared: boolean) => void;
  onCancel?: () => void;
};

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "2 favourites, 1 note and a sent selection", leaving out what's not there. */
function describeLeft(left: Left) {
  const parts = [
    left.favourites && plural(left.favourites, "favourite"),
    left.labels && plural(left.labels, "label"),
    left.notes && plural(left.notes, "note"),
    left.collections && plural(left.collections, "collection"),
    left.selections && "their sent selection",
    left.sent && plural(left.sent, "photo they sent", "photos they sent"),
  ].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] ?? "what they left";
}

/** Choose who a gallery is for, or add someone new. */
export function ClientPicker({ projectId, clients, current, onChosen, onCancel }: Props) {
  const ids = useId();
  const [known, setKnown] = useState(clients);
  const [adding, setAdding] = useState(clients.length === 0);
  const [chosen, setChosen] = useState(current?.id ?? "");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Waiting for the studio to agree to clear what the person before left.
  const [pending, setPending] = useState<{ clientId: string; left: Left } | null>(null);

  const term = query.trim().toLowerCase();
  const visible = term ? known.filter((client) => `${client.name ?? ""} ${client.email}`.toLowerCase().includes(term)) : known;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      let clientId = chosen;
      if (adding) {
        const added = await readApiJson<GalleryClient>(await send("/api/admin/users", "POST", { name, email, role: "CLIENT" }), "Couldn't add this client.");
        // Keep them, so trying again after a failure doesn't add them twice.
        setKnown((prev) => [added, ...prev]);
        setChosen(added.id);
        setAdding(false);
        clientId = added.id;
      }
      await choose(clientId, false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't choose this client.");
      setBusy(false);
    }
  };

  const choose = async (clientId: string, clear: boolean) => {
    const response = await send("/api/admin/gallery-client", "PATCH", { projectId, clientId, clear });
    if (response.status === 409) {
      const body = (await response.json().catch(() => null)) as { left?: Left } | null;
      if (body?.left) {
        setPending({ clientId, left: body.left });
        setBusy(false);
        return;
      }
    }
    const picked = await readApiJson<GalleryClient & { cleared?: boolean }>(response, "Couldn't choose this client.");
    onChosen({ id: picked.id, name: picked.name, email: picked.email }, Boolean(picked.cleared));
  };

  const confirmClear = async () => {
    if (!pending) return;
    setBusy(true);
    setError("");
    try {
      await choose(pending.clientId, true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't change the client.");
      setBusy(false);
    }
  };

  if (pending) {
    const next = known.find((client) => client.id === pending.clientId);
    const nextName = next?.name || next?.email || "the new client";
    const before = current?.name || current?.email || "The person before";
    return (
      <div className="space-y-5">
        <div className="flex gap-3.5 rounded-xl bg-[#FFF4E5] p-4 text-[15px] leading-6 text-trumi-ink">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-[#B45309]" aria-hidden="true" />
          <div className="space-y-2">
            <p className="font-semibold">Give this gallery to {nextName}?</p>
            <p>
              {before} has left {describeLeft(pending.left)} in it. All of that is cleared, so {nextName} starts fresh. Your photos stay as they are.
            </p>
            <p>The current link and code stop working. You'll make a new one for {nextName} next. This can't be undone.</p>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-hairline pt-5">
          <StudioButton look="quiet" className="px-3" onClick={() => setPending(null)} disabled={busy}>
            Back
          </StudioButton>
          <StudioButton look="danger" onClick={confirmClear} disabled={busy} autoFocus>
            {busy ? "One moment…" : `Clear and give to ${nextName}`}
          </StudioButton>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={save} className="space-y-5">
      {adding ? (
        <div className="space-y-5">
          <Field label="Client's name" value={name} onChange={(event) => setName(event.target.value)} required autoFocus autoComplete="off" />
          <Field label="Client's email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="off" hint="They don't need a password. They open the gallery with a link and a 6-digit code." />
        </div>
      ) : (
        <fieldset>
          <legend className="sr-only">Client</legend>
          {known.length >= SEARCH_FROM && (
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search clients" placeholder="Search by name or email" className={cn(fieldClass, "mb-3 h-12")} />
          )}
          <div className="max-h-[40vh] space-y-2 overflow-y-auto p-0.5">
            {visible.map((client) => (
              <label
                key={client.id}
                htmlFor={`${ids}-${client.id}`}
                className={cn(
                  "flex min-h-[60px] cursor-pointer items-center gap-3.5 rounded-xl border bg-white px-4 py-2.5 transition focus-within:ring-2 focus-within:ring-trumi-red/40",
                  chosen === client.id ? "border-trumi-ink" : "border-hairline hover:border-trumi-ink",
                )}
              >
                <input id={`${ids}-${client.id}`} type="radio" name={`${ids}-client`} required checked={chosen === client.id} onChange={() => setChosen(client.id)} className="h-[18px] w-[18px] shrink-0 accent-trumi-ink focus:outline-none" />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-trumi-ink">{client.name || client.email}</span>
                  {client.name && <span className="block truncate text-sm text-ink-soft">{client.email}</span>}
                </span>
              </label>
            ))}
            {visible.length === 0 && <p className="py-4 text-[15px] text-ink-soft">No client matches “{query.trim()}”.</p>}
          </div>
        </fieldset>
      )}
      {error && (
        <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-5">
        {adding ? (
          known.length > 0 ? (
            <StudioButton look="quiet" className="px-3" onClick={() => setAdding(false)} disabled={busy}>
              Choose from the list
            </StudioButton>
          ) : (
            <span />
          )
        ) : (
          <StudioButton onClick={() => setAdding(true)} disabled={busy}>
            <UserPlus size={16} /> New client
          </StudioButton>
        )}
        <div className="flex gap-2">
          {onCancel && (
            <StudioButton look="quiet" className="px-3" onClick={onCancel} disabled={busy}>
              Cancel
            </StudioButton>
          )}
          <StudioButton type="submit" look="primary" disabled={busy || (!adding && !chosen)}>
            {busy ? "One moment…" : "Continue"}
          </StudioButton>
        </div>
      </div>
    </form>
  );
}
