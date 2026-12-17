import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useState } from "react";
import type { GetServerSideProps } from "next";
import { AuthButton, AuthMessage, AuthShell, PasswordField, STUDIO_PHOTOS, authLinkClass } from "../components/auth/AuthShell";
import { readApiMessage } from "../lib/clientApi";

type Props = { token: string; email: string };

export default function ResetPage({ token, email }: Props) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [typing, setTyping] = useState(false);
  const [clicks, setClicks] = useState(0);
  const complete = Boolean(token && email);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (loading || notice) return;
    setError("");
    const fail = (message: string) => {
      setError(message);
      setClicks((value) => value + 1);
    };
    if (password.length < 8) return fail("Use at least 8 characters.");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email, password }),
      });
      if (!res.ok) return fail(await readApiMessage(res, "This link has expired. Ask for a new one from the sign-in page."));
      setNotice("Your password was changed. Taking you to sign in…");
      window.setTimeout(() => void router.push("/login"), 1400);
    } catch {
      fail("We couldn't change your password just now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      tab="New password"
      noindex
      formHeight={420}
      title={complete ? "Choose a new password" : "This link isn't complete"}
      intro={complete ? `For ${email}.` : "Open it again from the email we sent you, or ask for a new one from the sign-in page."}
      camera={{ photos: [STUDIO_PHOTOS[1], STUDIO_PHOTOS[0], STUDIO_PHOTOS[2]], open: typing && !loading ? 0 : 1, lookAway: typing && !loading, busy: loading, refusals: clicks, shots: notice ? 1 : 0 }}
    >
      {complete && (
        <form onSubmit={save} className="space-y-5" noValidate>
          {/* Lets password managers save the new password against the right account. */}
          <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
          <PasswordField
            label="New password"
            autoComplete="new-password"
            required
            minLength={8}
            autoFocus
            hint="At least 8 characters."
            value={password}
            invalid={Boolean(error)}
            onHiddenTyping={setTyping}
            onChange={(event) => {
              setPassword(event.target.value);
              setError("");
            }}
          />
          <AuthMessage error={error} notice={notice} />
          <AuthButton disabled={loading || Boolean(notice)}>{loading ? "Saving…" : "Save new password"}</AuthButton>
        </form>
      )}
      <Link href="/login" className={`${authLinkClass} mt-3`}>
        Back to sign in
      </Link>
    </AuthShell>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = async ({ query, res }) => {
  // The link holds a secret, so don't pass it on to other sites or keep a copy.
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return { props: { token: text(query.token), email: text(query.email) } };
};
