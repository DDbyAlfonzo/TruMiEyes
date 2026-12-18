import { GetServerSideProps } from "next";
import { FormEvent, useState } from "react";
import { getServerSession } from "next-auth";
import { Copy, MoreHorizontal, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { authOptions } from "../api/auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { readApiJson } from "../../lib/clientApi";
import { isEmailConfigured } from "../../lib/email";
import { StudioHeading, StudioShell } from "../../components/studio/StudioShell";
import { Confirm, Field, Modal, PillTabs, StudioButton } from "../../components/studio/ui";
import { cn } from "../../lib/utils";

type Role = "ADMIN" | "CLIENT";

export type StudioUser = {
  id: string;
  name: string | null;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
  galleryCount: number;
};

type UsersProps = { users: StudioUser[]; currentUserId: string; emailReady: boolean };
type Filter = "all" | Role;
type Dialog =
  | { kind: "add" }
  | { kind: "password"; user: Pick<StudioUser, "name" | "email">; password: string; isNew: boolean }
  | { kind: "manage" | "edit" | "remove" | "reset"; user: StudioUser };

const send = (url: string, method: string, body?: unknown) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

const displayName = (user: Pick<StudioUser, "name" | "email">) => user.name || user.email;

export default function UsersPage({ users: initialUsers, currentUserId, emailReady }: UsersProps) {
  const [users, setUsers] = useState(initialUsers);
  const [filter, setFilter] = useState<Filter>("all");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);

  const visible = filter === "all" ? users : users.filter((user) => user.role === filter);
  const close = () => setDialog(null);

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

  const update = (user: StudioUser, changes: Partial<Pick<StudioUser, "active" | "role" | "name" | "email">>, done: string) =>
    attempt(async () => {
      await readApiJson(await send(`/api/admin/users/${user.id}`, "PATCH", changes), "Couldn't save that change.");
      setUsers((prev) => prev.map((item) => (item.id === user.id ? { ...item, ...changes } : item)));
      close();
      toast.success(done);
    });

  const reset = (user: StudioUser) =>
    attempt(async () => {
      const result = await readApiJson<{ emailed?: boolean; email?: string; temporaryPassword?: string }>(
        await send(`/api/admin/users/${user.id}`, "PATCH", { action: "reset-password" }),
        "Couldn't reset the password.",
      );
      setUsers((prev) => prev.map((item) => (item.id === user.id ? { ...item, active: true } : item)));
      if (result.emailed) {
        close();
        toast.success(`A link to choose a new password is on its way to ${result.email}.`);
      } else if (result.temporaryPassword) {
        if (emailReady) toast.error("The email didn't send, so here's a temporary password to pass on instead.");
        setDialog({ kind: "password", user, password: result.temporaryPassword, isNew: false });
      }
    });

  const remove = (user: StudioUser) =>
    attempt(async () => {
      const result = await readApiJson<{ deleted: boolean; message?: string }>(
        await send(`/api/admin/users/${user.id}`, "DELETE"),
        "Couldn't remove this person.",
      );
      setUsers((prev) =>
        result.deleted ? prev.filter((item) => item.id !== user.id) : prev.map((item) => (item.id === user.id ? { ...item, active: false } : item)),
      );
      close();
      toast.success(result.deleted ? `${displayName(user)} was removed.` : result.message || `${displayName(user)} can no longer sign in.`);
    });

  return (
    <StudioShell title="Users">
      <main className="mx-auto max-w-[1000px] px-4 pb-20 pt-10 md:px-10 md:pt-16">
        <StudioHeading title="Users">
          <StudioButton look="primary" onClick={() => setDialog({ kind: "add" })}>
            <UserPlus size={17} /> Add user
          </StudioButton>
        </StudioHeading>

        <div className="mt-8">
          <PillTabs<Filter>
            label="Show users"
            value={filter}
            onChange={setFilter}
            items={[
              { id: "all", label: "Everyone", count: users.length },
              { id: "CLIENT", label: "Clients", count: users.filter((user) => user.role === "CLIENT").length },
              { id: "ADMIN", label: "Admins", count: users.filter((user) => user.role === "ADMIN").length },
            ]}
          />
        </div>

        {visible.length === 0 ? (
          <p className="mt-8 text-[15px] text-ink-soft">No {filter === "ADMIN" ? "admins" : "clients"} yet.</p>
        ) : (
          <ul className="mt-5 divide-y divide-hairline border-y border-hairline">
            {visible.map((user) => {
              const isYou = user.id === currentUserId;
              return (
                <li key={user.id} className="flex items-center gap-3 py-4 md:gap-4">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold uppercase",
                      user.active ? "bg-trumi-ink text-white" : "bg-stone text-ink-soft",
                    )}
                  >
                    {displayName(user)[0]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-trumi-ink">
                      {displayName(user)}
                      {isYou && <span className="font-normal text-ink-soft"> (you)</span>}
                    </span>
                    <span className="block truncate text-sm text-ink-soft">{user.email}</span>
                    <span className="mt-0.5 block text-[13px] text-ink-soft sm:hidden">
                      {user.role === "ADMIN" ? "Admin" : "Client"}
                      {!user.active && ", can't sign in"}
                    </span>
                  </span>
                  <span className="hidden w-40 shrink-0 text-sm text-trumi-ink sm:block">
                    {user.role === "ADMIN" ? "Admin" : `Client, ${user.galleryCount} ${user.galleryCount === 1 ? "gallery" : "galleries"}`}
                    {!user.active && <span className="block text-[13px] text-trumi-red-deep">Can't sign in</span>}
                  </span>
                  {isYou ? (
                    <span className="hidden w-[94px] shrink-0 sm:block" />
                  ) : (
                    <StudioButton look="danger" className="hidden w-[94px] px-0 sm:inline-flex" onClick={() => setDialog({ kind: "remove", user })} aria-label={`Remove ${displayName(user)}`}>
                      Remove
                    </StudioButton>
                  )}
                  <StudioButton look="quiet" className="w-11 px-0" onClick={() => setDialog({ kind: "manage", user })} aria-label={`Manage ${displayName(user)}`}>
                    <MoreHorizontal size={18} />
                  </StudioButton>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {dialog?.kind === "add" && (
        <AddUser
          onClose={close}
          onAdded={(user, password) => {
            setUsers((prev) => [user, ...prev]);
            setFilter("all");
            setDialog({ kind: "password", user, password, isNew: true });
          }}
        />
      )}

      {dialog?.kind === "manage" && (
        <Modal title={displayName(dialog.user)} onClose={close}>
          <p className="-mt-3 mb-5 break-words text-[15px] text-ink-soft">{dialog.user.email}</p>
          <div className="grid gap-2">
            <StudioButton disabled={busy} onClick={() => setDialog({ kind: "edit", user: dialog.user })}>
              Edit name or email
            </StudioButton>
            <StudioButton disabled={busy} onClick={() => setDialog({ kind: "reset", user: dialog.user })}>
              Reset password
            </StudioButton>
            {dialog.user.id !== currentUserId && (
              <>
                <StudioButton
                  disabled={busy}
                  onClick={() =>
                    update(
                      dialog.user,
                      { role: dialog.user.role === "ADMIN" ? "CLIENT" : "ADMIN" },
                      `${displayName(dialog.user)} is now ${dialog.user.role === "ADMIN" ? "a client" : "an admin"}.`,
                    )
                  }
                >
                  {dialog.user.role === "ADMIN" ? "Change to client" : "Make admin"}
                </StudioButton>
                <StudioButton
                  disabled={busy}
                  onClick={() =>
                    update(dialog.user, { active: !dialog.user.active }, `${displayName(dialog.user)} ${dialog.user.active ? "can no longer" : "can now"} sign in.`)
                  }
                >
                  {dialog.user.active ? "Stop them signing in" : "Let them sign in again"}
                </StudioButton>
                <StudioButton look="danger" disabled={busy} onClick={() => setDialog({ kind: "remove", user: dialog.user })}>
                  Remove user
                </StudioButton>
              </>
            )}
          </div>
        </Modal>
      )}

      {dialog?.kind === "edit" && (
        <EditUser
          user={dialog.user}
          onClose={close}
          onSaved={(changes) => {
            setUsers((prev) => prev.map((item) => (item.id === dialog.user.id ? { ...item, ...changes } : item)));
            close();
            toast.success("Changes saved.");
          }}
        />
      )}

      {dialog?.kind === "reset" && (
        <Confirm
          title={`Reset ${dialog.user.id === currentUserId ? "your" : `${displayName(dialog.user)}'s`} password?`}
          body={
            emailReady
              ? `We'll email ${dialog.user.id === currentUserId ? "you" : displayName(dialog.user)} a TruMiEyes link to choose a new password. The current one keeps working until then.`
              : "The current password stops working straight away. You'll get a temporary one to pass on."
          }
          action={emailReady ? "Send reset link" : "Reset password"}
          busy={busy}
          onConfirm={() => reset(dialog.user)}
          onClose={close}
        />
      )}

      {dialog?.kind === "remove" && (
        <Confirm
          title={`Remove ${displayName(dialog.user)}?`}
          body={
            dialog.user.galleryCount > 0
              ? "They'll lose access straight away. Their galleries and choices stay in the studio, so they'll be listed here as unable to sign in."
              : "They'll lose access straight away. This can't be undone."
          }
          action="Remove user"
          busy={busy}
          onConfirm={() => remove(dialog.user)}
          onClose={close}
        />
      )}

      {dialog?.kind === "password" && (
        <Modal title={dialog.isNew ? `${displayName(dialog.user)} was added` : "New temporary password"} onClose={close}>
          <p className="text-[15px] leading-7 text-ink-soft">Copy this password now. It won't be shown again.</p>
          <p className="mt-4 break-all rounded-xl border border-hairline bg-white p-4 font-mono text-lg text-trumi-ink">{dialog.password}</p>
          <p className="mt-3 text-[13px] leading-5 text-ink-soft">Clients can also open their gallery with its link and 6-digit code, without a password.</p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <StudioButton
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(dialog.password);
                  toast.success("Password copied.");
                } catch {
                  toast.error("Couldn't copy. Select the password and copy it yourself.");
                }
              }}
            >
              <Copy size={16} /> Copy password
            </StudioButton>
            <StudioButton look="ink" onClick={close}>
              Done
            </StudioButton>
          </div>
        </Modal>
      )}
    </StudioShell>
  );
}

function EditUser({ user, onClose, onSaved }: { user: StudioUser; onClose: () => void; onSaved: (changes: Pick<StudioUser, "name" | "email">) => void }) {
  const [name, setName] = useState(user.name || "");
  const [email, setEmail] = useState(user.email);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const saved = await readApiJson<Pick<StudioUser, "name" | "email">>(await send(`/api/admin/users/${user.id}`, "PATCH", { name, email }), "Couldn't save these changes.");
      onSaved({ name: saved.name, email: saved.email });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save these changes.");
      setSaving(false);
    }
  };

  return (
    <Modal title="Edit user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Name" value={name} onChange={(event) => setName(event.target.value)} required autoFocus autoComplete="off" maxLength={120} />
        <Field label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="off" hint="They'll sign in with this email from now on. Their password stays the same." />
        {error && (
          <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <StudioButton onClick={onClose}>Cancel</StudioButton>
          <StudioButton type="submit" look="primary" disabled={saving || !name.trim()}>
            {saving ? "Saving…" : "Save changes"}
          </StudioButton>
        </div>
      </form>
    </Modal>
  );
}

function AddUser({ onClose, onAdded }: { onClose: () => void; onAdded: (user: StudioUser, password: string) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("CLIENT");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { temporaryPassword, ...user } = await readApiJson<Omit<StudioUser, "galleryCount"> & { temporaryPassword: string }>(
        await send("/api/admin/users", "POST", { name, email, role }),
        "Couldn't add this person.",
      );
      onAdded({ ...user, galleryCount: 0 }, temporaryPassword);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't add this person.");
      setSaving(false);
    }
  };

  return (
    <Modal title="Add user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Name" value={name} onChange={(event) => setName(event.target.value)} required autoFocus autoComplete="off" maxLength={120} />
        <Field label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="off" />
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-trumi-ink">Access</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["CLIENT", "Client", "Sees only their own galleries"],
                ["ADMIN", "Admin", "Manages galleries and users"],
              ] as const
            ).map(([value, label, hint]) => (
              <label
                key={value}
                className={cn(
                  "cursor-pointer rounded-xl border bg-white p-3.5 transition focus-within:ring-2 focus-within:ring-trumi-red/40",
                  role === value ? "border-trumi-ink shadow-[0_0_0_1px_#231F20]" : "border-hairline hover:border-trumi-ink",
                )}
              >
                <span className="flex items-center gap-2.5 text-[15px] font-semibold text-trumi-ink">
                  <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="h-4 w-4 accent-[#231F20]" />
                  {label}
                </span>
                <span className="mt-1 block text-[13px] leading-5 text-ink-soft">{hint}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <StudioButton onClick={onClose}>Cancel</StudioButton>
          <StudioButton type="submit" look="primary" disabled={saving}>
            {saving ? "Adding…" : "Add user"}
          </StudioButton>
        </div>
      </form>
    </Modal>
  );
}

export const getServerSideProps: GetServerSideProps<UsersProps> = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "ADMIN") return { redirect: { destination: "/login", permanent: false } };

  const users = await prisma.user.findMany({
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true, _count: { select: { projects: true } } },
  });
  return {
    props: {
      currentUserId: session.user.id,
      emailReady: isEmailConfigured() && Boolean(process.env.NEXTAUTH_URL),
      users: users.map(({ _count, ...user }) => ({ ...user, createdAt: user.createdAt.toISOString(), galleryCount: _count.projects })),
    },
  };
};
