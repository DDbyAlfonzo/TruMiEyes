import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { STATUS_NAMES } from "../../lib/projectStatus";
import { cn } from "../../lib/utils";
import type { AppProjectStatus } from "../../lib/workflowRules";

const DOT: Record<AppProjectStatus, string> = {
  DRAFT: "border-2 border-ink-soft",
  SHARED: "bg-[#2E7D4F]",
  IN_REVIEW: "bg-[#C77700]",
  APPROVED: "bg-[#2E7D4F]",
  COMPLETED: "bg-trumi-ink",
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40";

type Props = { status: AppProjectStatus; clientName: string; busy: boolean; onChoose: (next: AppProjectStatus) => void };

/** Where the gallery is, and what each other status would do. */
export function StatusMenu({ status, clientName, busy, onChoose }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const choices: { id: AppProjectStatus; about: string }[] = [
    { id: "DRAFT", about: `Only you can see it. ${clientName === "the client" ? "The client" : clientName} can't open it.` },
    { id: "SHARED", about: `${clientName === "the client" ? "The client" : clientName} can open it and choose photos.` },
    // Asking for changes needs a message, so it starts from the Picks tab.
    ...(status === "IN_REVIEW" ? [{ id: "IN_REVIEW" as const, about: "You asked for changes to their picks." }] : []),
    { id: "APPROVED", about: "You're happy with their picks and busy editing." },
    { id: "COMPLETED", about: "The finished photos are in the gallery, ready to save." },
  ];

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        button.current?.focus();
      } else if (ref.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={button}
        type="button"
        disabled={busy}
        aria-expanded={open}
        aria-label={`Status: ${STATUS_NAMES[status]}. Change it`}
        onClick={() => setOpen(!open)}
        className={cn("inline-flex h-11 items-center gap-2.5 whitespace-nowrap rounded-full border border-hairline bg-white px-4 text-sm font-semibold text-trumi-ink transition hover:border-trumi-ink disabled:opacity-60", FOCUS)}
      >
        <span aria-hidden="true" className={cn("h-2.5 w-2.5 rounded-full", DOT[status])} />
        {STATUS_NAMES[status]}
        <ChevronDown size={16} className={cn("transition", open && "rotate-180")} />
      </button>
      {open && (
        <ul aria-label="Gallery status" className="absolute left-0 top-[52px] z-40 w-[min(320px,calc(100vw-32px))] rounded-2xl border border-hairline bg-white p-2 shadow-[0_20px_50px_rgba(35,31,32,0.16)]">
          {choices.map((choice) => (
            <li key={choice.id}>
              <button
                type="button"
                aria-current={choice.id === status || undefined}
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  if (choice.id !== status) onChoose(choice.id);
                }}
                className={cn("flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-paper", FOCUS)}
              >
                <span aria-hidden="true" className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", DOT[choice.id])} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold leading-6 text-trumi-ink">{STATUS_NAMES[choice.id]}</span>
                  <span className="block break-words text-[13px] leading-5 text-ink-soft">{choice.about}</span>
                </span>
                {choice.id === status && <Check size={17} className="mt-1 shrink-0 text-trumi-ink" aria-label="Current" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
