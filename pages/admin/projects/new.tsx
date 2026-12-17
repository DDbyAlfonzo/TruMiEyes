import { GetServerSideProps } from "next";
import { FormEvent, useId, useState } from "react";
import { useRouter } from "next/router";
import { getServerSession } from "next-auth";
import { authOptions } from "../../api/auth/[...nextauth]";
import { prisma } from "../../../lib/prisma";
import { useAppPaths } from "../../../lib/appPaths";
import { readApiJson } from "../../../lib/clientApi";
import { CloseDateField, NO_PICK_RULES, PickRulesFields } from "../../../components/studio/PickRulesFields";
import { StudioHeading, StudioShell } from "../../../components/studio/StudioShell";
import { Field, StudioButton, fieldClass, selectClass } from "../../../components/studio/ui";
import { cn } from "../../../lib/utils";

type Client = { id: string; email: string; name: string | null };

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const NEW_CLIENT = "new";

export default function NewGalleryPage({ clients: initialClients }: { clients: Client[] }) {
  const router = useRouter();
  const { admin } = useAppPaths();
  const ids = useId();
  const [clients, setClients] = useState(initialClients);
  const [clientId, setClientId] = useState(initialClients[0]?.id || NEW_CLIENT);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState(NO_PICK_RULES);
  const [closeDate, setCloseDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      let owner = clientId;
      if (owner === NEW_CLIENT) {
        const client = await readApiJson<Client>(await post("/api/admin/users", { name, email, role: "CLIENT" }), "Couldn't add this client.");
        // Keep the new client selected, so trying again after a failure doesn't add them twice.
        setClients((prev) => [client, ...prev]);
        setClientId(client.id);
        owner = client.id;
      }
      const gallery = await readApiJson<{ id: string }>(
        await post("/api/admin/projects", { title, description, clientId: owner, ...rules, closeDate }),
        "Couldn't create the gallery.",
      );
      await router.push(`${admin}/projects/${gallery.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't create the gallery.");
      setSaving(false);
    }
  };

  return (
    <StudioShell title="New gallery">
      <main className="mx-auto max-w-2xl px-4 pb-20 pt-10 md:px-10 md:pt-16">
        <StudioHeading title="New gallery" />
        <form onSubmit={create} className="mt-10 space-y-6">
          <Field label="Gallery name" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Thandi & Sipho" required maxLength={120} />
          <div>
            <label htmlFor={`${ids}-client`} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
              Client
            </label>
            <select id={`${ids}-client`} value={clientId} onChange={(event) => setClientId(event.target.value)} className={cn(selectClass, "h-12")}>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name ? `${client.name} (${client.email})` : client.email}
                </option>
              ))}
              <option value={NEW_CLIENT}>Add a new client</option>
            </select>
          </div>
          {clientId === NEW_CLIENT && (
            <div className="grid gap-6 rounded-xl border border-hairline bg-white p-4 sm:grid-cols-2 md:p-5">
              <Field label="Client's name" value={name} onChange={(event) => setName(event.target.value)} required autoComplete="off" />
              <Field label="Client's email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="off" />
              <p className="text-[13px] leading-5 text-ink-soft sm:col-span-2">They don't need a password. You'll send them a gallery link and a 6-digit code.</p>
            </div>
          )}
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
          <CloseDateField value={closeDate} onChange={setCloseDate} />
          {error && (
            <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
              {error}
            </p>
          )}
          <StudioButton type="submit" look="primary" disabled={saving} className="w-full sm:w-auto">
            {saving ? "Creating…" : "Create gallery"}
          </StudioButton>
        </form>
      </main>
    </StudioShell>
  );
}

export const getServerSideProps: GetServerSideProps<{ clients: Client[] }> = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return { redirect: { destination: "/login", permanent: false } };

  const clients = await prisma.user.findMany({
    where: { role: "CLIENT", active: true },
    select: { id: true, email: true, name: true },
    orderBy: { createdAt: "desc" },
  });
  return { props: { clients } };
};
