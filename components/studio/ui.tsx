import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff, X } from "lucide-react";
import { cn } from "../../lib/utils";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40";

const BUTTON_STYLES = {
  primary: "bg-trumi-red text-white hover:bg-trumi-red-deep",
  ink: "bg-trumi-ink text-white hover:bg-black",
  outline: "border border-hairline bg-white text-trumi-ink hover:border-trumi-ink",
  quiet: "text-trumi-ink hover:bg-stone",
  danger: "border border-trumi-red/40 bg-white text-trumi-red-deep hover:border-trumi-red-deep",
};

export type StudioButtonStyle = keyof typeof BUTTON_STYLES;

export const buttonClass = (look: StudioButtonStyle = "outline", className?: string) =>
  cn(
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-sm font-semibold transition disabled:pointer-events-none disabled:opacity-50",
    FOCUS,
    BUTTON_STYLES[look],
    className,
  );

export const StudioButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { look?: StudioButtonStyle }>(
  ({ look = "outline", className, type = "button", ...props }, ref) => (
    <button ref={ref} type={type} className={buttonClass(look, className)} {...props} />
  ),
);
StudioButton.displayName = "StudioButton";

export const fieldClass =
  "w-full rounded-xl border border-hairline bg-white px-3.5 text-[15px] text-trumi-ink placeholder:text-ink-soft/80 focus:border-trumi-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-trumi-ink/20 disabled:opacity-60";

/** Same field, with room for a chevron (drawn in globals.css). */
export const selectClass = `${fieldClass} studio-select`;

export function Field({ label, hint, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
        {label}
      </label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} className={cn(fieldClass, "h-12")} {...props} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] leading-5 text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

/** A password box with an eye to show or hide what's typed. */
export function PasswordInputField({ label, hint, className, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string; hint?: string }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
        {label}
      </label>
      <div className="relative">
        <input id={id} type={shown ? "text" : "password"} aria-describedby={hint ? `${id}-hint` : undefined} className={cn(fieldClass, "h-12 pr-12")} {...props} />
        <button
          type="button"
          // Keeps the cursor, and the phone's keyboard, where it was.
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => setShown((value) => !value)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft hover:text-trumi-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40"
        >
          {shown ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] leading-5 text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

type ModalProps = { title: string; onClose: () => void; children: ReactNode; wide?: boolean };

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([tabindex="-1"]),select:not([disabled]),textarea:not([disabled])';

/** Keeps keyboard focus inside, closes on Escape or a tap outside, and hands focus back on close. */
export function Modal({ title, onClose, children, wide }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
      if (event.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => item.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (event.shiftKey && (current === first || current === ref.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (current === last || !ref.current.contains(current))) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-trumi-ink/60 p-3 sm:items-center"
      onPointerDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        data-modal
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "gallery-theme max-h-[calc(100dvh-24px)] w-full overflow-y-auto rounded-2xl p-5 shadow-[0_30px_80px_rgba(35,31,32,0.3)] outline-none md:p-7",
          wide ? "max-w-5xl" : "max-w-lg",
        )}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 id={titleId} className="min-w-0 break-words font-display text-2xl font-light leading-tight text-trumi-ink md:text-3xl">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={cn("-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-trumi-ink hover:bg-stone", FOCUS)}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

type ConfirmProps = {
  title: string;
  body: string;
  action: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

export function Confirm({ title, body, action, busy, onConfirm, onClose }: ConfirmProps) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-[15px] leading-7 text-ink-soft">{body}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <StudioButton onClick={onClose}>Cancel</StudioButton>
        <StudioButton look="primary" onClick={onConfirm} disabled={busy}>
          {busy ? "One moment…" : action}
        </StudioButton>
      </div>
    </Modal>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("inline-flex min-h-[44px] items-center gap-3 rounded-full text-left text-sm text-trumi-ink disabled:opacity-60", FOCUS)}
    >
      <span className={cn("relative h-6 w-10 shrink-0 rounded-full transition", checked ? "bg-trumi-ink" : "bg-[#8F8D87]")}>
        <span className={cn("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform", checked && "translate-x-4")} />
      </span>
      {label}
    </button>
  );
}

type TabItem<T extends string> = { id: T; label: string; count: number | null; alert?: boolean };

/** Same pill filters as the client gallery. */
export function PillTabs<T extends string>({ items, value, onChange, label }: { items: TabItem<T>[]; value: T; onChange: (id: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // On narrow screens the row scrolls, so bring the chosen tab into view.
  useEffect(() => {
    const row = ref.current;
    const active = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && active) row.scrollTo({ left: active.offsetLeft - row.offsetLeft - 16, behavior: "smooth" });
  }, [value]);

  return (
    <div ref={ref} role="group" aria-label={label} className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={cn(
              "relative inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm transition md:h-10",
              FOCUS,
              active ? "border-trumi-ink bg-trumi-ink text-white" : "border-hairline text-trumi-ink hover:border-trumi-ink",
            )}
          >
            {item.label}
            {item.count !== null && <span className={cn("tabular-nums", active ? "text-white/75" : "text-ink-soft")}>{item.count}</span>}
            {item.alert && (
              <>
                <span className="h-2 w-2 rounded-full bg-trumi-red" aria-hidden="true" />
                <span className="sr-only">has something new</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-ink-soft/30 px-6 py-16 text-center">
      <p className="font-display text-2xl font-light text-trumi-ink">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-[15px] leading-7 text-ink-soft">{body}</p>
      {children && <div className="mt-6 flex justify-center">{children}</div>}
    </div>
  );
}
