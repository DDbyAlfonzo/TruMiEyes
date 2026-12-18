import { FormEvent, useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/router";
import { AuthButton, AuthField, AuthMessage, AuthShell, PasswordField, authLinkClass } from "../components/auth/AuthShell";
import { readApiMessage } from "../lib/clientApi";
import { markClientHere } from "../lib/clientPresence";
import { STUDIO_CONTACT_NAME } from "../lib/studio";

const REMEMBER_KEY = "trumi:last-email";

type Status = "idle" | "loading" | "success";

export default function LoginPage({ afterSignIn }: { afterSignIn?: string }) {
  const router = useRouter();
  /** Already signed in as an admin, and signing in to another account. */
  const adding = router.query.add === "1";
  const idle = router.query.idle === "1" && !adding;
  const away = router.query.away === "1" && !adding;
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [clicks, setClicks] = useState(0);
  const [typingPassword, setTypingPassword] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Remember the studio email on this device so sign-in is one field.
  useEffect(() => {
    // The remembered email is the account they're switching away from.
    if (new URLSearchParams(window.location.search).get("add") === "1") return;
    try {
      const saved = window.localStorage.getItem(REMEMBER_KEY);
      if (saved) {
        setEmail(saved);
        passwordRef.current?.focus();
      }
    } catch {
      // Storage unavailable — fine.
    }
  }, []);

  const fail = (message: string) => {
    setError(message);
    setStatus("idle");
    setClicks((value) => value + 1);
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (status !== "idle") return;
    setError("");
    setNotice("");
    if (!email.trim() || !password) return fail("Enter your email and password to continue.");
    setStatus("loading");
    try {
      const cleanEmail = email.trim().toLowerCase();
      const result = await signIn("credentials", { email: cleanEmail, password, redirect: false });
      if (result?.error === "TOO_MANY_SIGN_INS") return fail("Too many tries. Wait 15 minutes, then try again.");
      if (!result?.ok || result.error) return fail("That email and password don't match. Try again, or reset your password.");
      try {
        window.localStorage.setItem(REMEMBER_KEY, cleanEmail);
      } catch {
        // ignore
      }
      setStatus("success");
      const session = await (await fetch("/api/auth/session")).json().catch(() => null);
      // Time for the flash.
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      const role = session?.user?.role as "ADMIN" | "CLIENT" | undefined;
      if (role === "CLIENT") markClientHere("/login");
      await router.replace(afterSignIn || (role === "ADMIN" ? "/admin" : "/client"));
    } catch {
      fail("We couldn't sign you in just now. Please try again.");
    }
  };

  const handleReset = async () => {
    if (!email.trim()) return fail("Enter your email first, then tap “Forgot password?”.");
    setError("");
    setNotice("");
    setResetting(true);
    try {
      const res = await fetch("/api/auth/request-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      if (res.ok) setNotice(`If ${email.trim()} has an account, a reset link is on its way.`);
      else fail(await readApiMessage(res, "We couldn't send a reset link."));
    } catch {
      fail("We couldn't send a reset link.");
    } finally {
      setResetting(false);
    }
  };

  const busy = status !== "idle";

  return (
    <AuthShell
      tab="Sign in"
      title={adding ? "Switch account" : "Welcome back"}
      intro={adding ? "Sign in once, then switch from your account menu." : idle ? "You were away for an hour, so we signed you out to keep your galleries safe." : away ? "You left your gallery, so we locked it to keep your photos private. Sign in again to carry on." : "Sign in to your studio."}
      // The camera looks away while a password is typed, works while signing in, then takes a picture.
      camera={{
        open: typingPassword && !busy ? 0 : 1,
        lookAway: typingPassword && !busy,
        busy: status === "loading",
        refusals: clicks,
        shots: status === "success" ? 1 : 0,
      }}
    >
      <form onSubmit={handleLogin} className="space-y-4" noValidate>
        <AuthField
          label="Email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={email}
          invalid={Boolean(error)}
          onChange={(event) => {
            setEmail(event.target.value);
            setError("");
          }}
        />
        <div>
          <PasswordField
            ref={passwordRef}
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            invalid={Boolean(error)}
            onHiddenTyping={setTypingPassword}
            onChange={(event) => {
              setPassword(event.target.value);
              setError("");
            }}
          />
          <button type="button" onClick={handleReset} disabled={busy || resetting} className={`${authLinkClass} mt-1`}>
            {resetting ? "Sending link…" : "Forgot password?"}
          </button>
        </div>
        <AuthMessage error={error} notice={notice} />
        <AuthButton disabled={busy}>{status === "idle" ? "Sign in" : status === "loading" ? "Signing in…" : "Opening your studio…"}</AuthButton>
      </form>
      <p className="mt-5 border-t border-white/25 pt-4 text-[14px] leading-5 text-white/90">
        {adding ? (
          <Link href="/admin" className={authLinkClass}>
            Stay in this account
          </Link>
        ) : (
          <>
            <span className="font-semibold text-white">Here for your photos?</span> Open the link {STUDIO_CONTACT_NAME} sent you. You won't need a password.
          </>
        )}
      </p>
    </AuthShell>
  );
}
