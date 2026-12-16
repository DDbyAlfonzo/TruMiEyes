import { GetServerSideProps } from "next";
import { FormEvent, useState } from "react";
import { getServerSession } from "next-auth";
import { toast } from "sonner";
import { authOptions } from "../api/auth/[...nextauth]";
import { prisma } from "../../lib/prisma";
import { readApiJson } from "../../lib/clientApi";
import { StudioHeading, StudioShell } from "../../components/studio/StudioShell";
import { Field, StudioButton } from "../../components/studio/ui";

type SettingsProps = { account: { id: string; name: string | null; email: string } };

export default function AccountPage({ account }: SettingsProps) {
  const [name, setName] = useState(account.name || "");
  const [email, setEmail] = useState(account.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await readApiJson(
        await fetch("/api/admin/account", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, currentPassword, newPassword }),
        }),
        "Couldn't save your account.",
      );
      setCurrentPassword("");
      setNewPassword("");
      toast.success(newPassword ? "Your password was changed." : "Your account was saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't save your account.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <StudioShell title="Your account">
      <main className="mx-auto max-w-2xl px-4 pb-20 pt-10 md:px-10 md:pt-16">
        <StudioHeading title="Your account" />
        <form onSubmit={save} className="mt-10 space-y-6">
          <Field label="Name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
          <Field label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
          <div className="space-y-6 border-t border-hairline pt-6">
            <Field
              label="Current password"
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required={Boolean(newPassword)}
              autoComplete="current-password"
              hint="Only needed to change your password."
            />
            <Field
              label="New password"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              autoComplete="new-password"
              hint="At least 8 characters."
            />
          </div>
          {error && (
            <p role="alert" className="text-[15px] leading-6 text-trumi-red-deep">
              {error}
            </p>
          )}
          <StudioButton type="submit" look="primary" disabled={saving} className="w-full sm:w-auto">
            {saving ? "Saving…" : "Save changes"}
          </StudioButton>
        </form>
      </main>
    </StudioShell>
  );
}

export const getServerSideProps: GetServerSideProps = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  if (!session || session.user?.role !== "ADMIN" || !session.user.id) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  const account = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true },
  });

  if (!account) {
    return { redirect: { destination: "/login", permanent: false } };
  }

  return { props: { account } };
};
