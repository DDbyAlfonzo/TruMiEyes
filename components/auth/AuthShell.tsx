import Head from "next/head";
import Link from "next/link";
import { forwardRef, useId, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "../../lib/utils";
import type { CameraPhoto } from "../../lib/camera3d";
import { Camera3D, type CameraSceneProps } from "./Camera3D";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/50 focus-visible:ring-offset-2 focus-visible:ring-offset-paper";

type AuthShellProps = {
  /** Browser tab title. */
  tab: string;
  title: string;
  intro: ReactNode;
  camera: CameraSceneProps;
  noindex?: boolean;
  /** Roughly how tall the form is on a phone, so the camera can have the rest. */
  formHeight?: number;
  children: ReactNode;
};

/** Every way in shares this frame: the studio's camera, live, and one thing to do beside it. */
export function AuthShell({ tab, title, intro, camera, noindex, formHeight = 452, children }: AuthShellProps) {
  return (
    <div className="auth gallery-theme" style={{ "--auth-form": `${formHeight}px` } as CSSProperties}>
      <Head>
        <title>{`${tab} | TruMiEyes`}</title>
        {noindex && <meta name="robots" content="noindex" />}
        <meta name="theme-color" content="#D22027" />
      </Head>
      <div className="auth-stage">
        <img src="/brand/logo-mono.svg" alt="TruMiEyes" width={160} height={51} className="auth-logo" />
        <Camera3D {...camera} className="auth-camera" />
      </div>
      <div className="auth-panel">
        <main className="auth-main">
          <h1 className="break-words font-display text-[40px] font-extralight leading-[1.05] text-trumi-ink sm:text-5xl xl:text-6xl">{title}</h1>
          <p className="mt-3 text-[16px] leading-7 text-ink-soft">{intro}</p>
          <div className="mt-7">{children}</div>
        </main>
        <footer className="auth-footer">
          <span>© {new Date().getFullYear()} Tru Mi Eyes (Pty) Ltd</span>
          <Link href="/privacy" className={cn("-my-3 inline-flex h-11 items-center rounded underline underline-offset-4 hover:text-trumi-ink", FOCUS)}>
            Privacy
          </Link>
        </footer>
      </div>
    </div>
  );
}

type AuthFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; invalid?: boolean; trailing?: ReactNode };

export const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(({ label, hint, invalid, trailing, className, ...props }, ref) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-semibold text-trumi-ink">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={cn(
            "h-14 w-full rounded-2xl border bg-white px-4 text-[16px] text-trumi-ink outline-none transition focus:border-trumi-ink focus:ring-4 focus:ring-trumi-ink/10",
            invalid ? "border-trumi-red-deep" : "border-[#8F8D87] hover:border-trumi-ink",
            trailing && "pr-14",
            className,
          )}
          {...props}
        />
        {trailing && <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</div>}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm leading-5 text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
});
AuthField.displayName = "AuthField";

type PasswordFieldProps = Omit<AuthFieldProps, "type" | "trailing"> & {
  /** True while a password is being typed out of sight, so the lens can look away. */
  onHiddenTyping?: (hidden: boolean) => void;
};

export const PasswordField = forwardRef<HTMLInputElement, PasswordFieldProps>(({ onHiddenTyping, hint, ...props }, ref) => {
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  return (
    <AuthField
      ref={ref}
      {...props}
      type={shown ? "text" : "password"}
      hint={capsLock && focused ? "Caps Lock is on." : hint}
      onFocus={() => {
        setFocused(true);
        onHiddenTyping?.(!shown);
      }}
      onBlur={() => {
        setFocused(false);
        onHiddenTyping?.(false);
      }}
      onKeyUp={(event) => setCapsLock(event.getModifierState?.("CapsLock") ?? false)}
      trailing={
        <button
          type="button"
          // Keeps the cursor, and the phone's keyboard, where it was.
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            setShown(!shown);
            if (focused) onHiddenTyping?.(shown);
          }}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className={cn("inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft hover:text-trumi-ink", FOCUS)}
        >
          {shown ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      }
    />
  );
});
PasswordField.displayName = "PasswordField";

export function AuthButton({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className={cn("inline-flex h-14 w-full items-center justify-center rounded-full bg-trumi-red text-[16px] font-semibold text-white transition hover:bg-trumi-red-deep disabled:bg-hairline disabled:text-ink-soft", FOCUS)}
    >
      {children}
    </button>
  );
}

/** Errors and good news, read out as they appear. */
export function AuthMessage({ error, notice }: { error?: string; notice?: string }) {
  return (
    <p aria-live="assertive" className={cn("text-[15px] leading-6", error ? "text-trumi-red-deep" : "text-[#216B43]", !error && !notice && "hidden")}>
      {error || notice}
    </p>
  );
}

export const authLinkClass = cn("inline-flex h-11 items-center rounded text-[15px] text-trumi-ink underline underline-offset-4 hover:text-trumi-red-deep disabled:opacity-60", FOCUS);

/** The studio's own work. x and y say which part to keep when it's cropped. */
export const STUDIO_PHOTOS: CameraPhoto[] = [
  { src: "/login/2.jpg", x: 0.5, y: 0.45 },
  { src: "/login/1.jpg", x: 0.08, y: 0.5 },
  { src: "/login/3.jpg", x: 0.92, y: 0.5 },
];
