import { FormEvent, useId, useState } from "react";
import { UserPlus } from "lucide-react";
import { readApiJson } from "../../lib/clientApi";
import { cn } from "../../lib/utils";
import { Field, StudioButton, fieldClass } from "./ui";

export type GalleryClient = { id: string; name: string | null; email: string };

const send = (url: string, method: string, body: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** More than this many and a search box appears. */
const SEARCH_FROM = 7;

type Props = { projectId: string; clients: GalleryClient[]; current: GalleryClient | null; onChosen: (client: GalleryClient) => void; onCancel?: () => void };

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
      onChosen(await readApiJson<GalleryClient>(await send("/api/admin/gallery-client", "PATCH", { projectId, clientId }), "Couldn't choose this client."));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't choose this client.");
      setBusy(false);
    }
  };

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
