import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useState } from "react";
import { AuthButton, AuthField, AuthMessage, AuthShell, PasswordField, STUDIO_PHOTOS, authLinkClass } from "../components/auth/AuthShell";
import { readApiMessage } from "../lib/clientApi";

export default function AdminSignup() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [typing, setTyping] = useState(false);
  const [clicks, setClicks] = useState(0);

  const edit = (set: (value: string) => void) => (event: { target: { value: string } }) => {
    set(event.target.value);
    setError("");
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (loading || notice) return;
    const fail = (message: string) => {
      setError(message);
      setClicks((value) => value + 1);
    };
    if (!name.trim() || !email.trim() || !invite.trim()) return fail("Fill in your name, email and invite code.");
    if (password.length < 8) return fail("Use at least 8 characters for your password.");
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/admin-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase(), password, invite: invite.trim() }),
      });
      if (!res.ok) return fail(await readApiMessage(res, "We couldn't create your account."));
      setNotice("Your account is ready. Taking you to sign in…");
      window.setTimeout(() => void router.push("/login"), 1400);
    } catch {
      fail("We couldn't create your account just now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      tab="Join the studio"
      noindex
      title="Join the studio"
      intro="Use the invite code you were given to create an admin account."
      camera={{ photos: [STUDIO_PHOTOS[2], STUDIO_PHOTOS[0], STUDIO_PHOTOS[1]], open: typing && !loading ? 0 : 1, lookAway: typing && !loading, busy: loading, refusals: clicks, shots: notice ? 1 : 0 }}
    >
      <form onSubmit={create} className="space-y-4" noValidate>
        <AuthField label="Name" autoComplete="name" required value={name} onChange={edit(setName)} />
        <AuthField label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={edit(setEmail)} />
        <PasswordField label="Password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." value={password} onHiddenTyping={setTyping} onChange={edit(setPassword)} />
        <AuthField label="Invite code" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={invite} onChange={edit(setInvite)} />
        <AuthMessage error={error} notice={notice} />
        <AuthButton disabled={loading || Boolean(notice)}>{loading ? "Creating your account…" : "Create account"}</AuthButton>
      </form>
      <Link href="/login" className={`${authLinkClass} mt-3`}>
        Back to sign in
      </Link>
    </AuthShell>
  );
}
