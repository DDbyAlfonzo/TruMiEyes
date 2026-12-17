import { ArrowRight, Check, ImagePlus, ListChecks, Send, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/utils";

type Step = { id: string; icon: LucideIcon; title: string; text: string; done: boolean; optional?: boolean; onOpen: () => void };

type Props = {
  photoCount: number;
  coverChosen: boolean;
  /** "Choose 20 photos", or null when nothing is set. */
  rules: string | null;
  clientName: string | null;
  onPhotos: () => void;
  onCover: () => void;
  onRules: () => void;
  onShare: () => void;
};

/** What's left before a draft gallery goes out. It reads the gallery itself, so leaving and coming back picks up in the same place. */
export function SetupGuide({ photoCount, coverChosen, rules, clientName, onPhotos, onCover, onRules, onShare }: Props) {
  const steps: Step[] = [
    { id: "photos", icon: ImagePlus, title: "Add photos", text: photoCount > 0 ? `${photoCount} ${photoCount === 1 ? "photo" : "photos"} added` : "Upload them and sort them into sections", done: photoCount > 0, onOpen: onPhotos },
    { id: "cover", icon: Sparkles, title: "Choose the cover", text: coverChosen ? "Cover chosen" : "Or leave it on the first photo", done: coverChosen, optional: true, onOpen: onCover },
    { id: "rules", icon: ListChecks, title: "Set the rules", text: rules ?? "How many to pick, and by when", done: rules !== null, optional: true, onOpen: onRules },
    { id: "share", icon: Send, title: "Choose the client and share", text: clientName ? `For ${clientName}. Not shared yet` : "Pick or add a client, then send the link", done: false, onOpen: onShare },
  ];
  const next = steps.find((step) => !step.done);

  return (
    <section aria-labelledby="setup" className="mt-6">
      <h2 id="setup" className="text-base font-semibold text-trumi-ink">
        Get this gallery ready
      </h2>
      <p className="mt-0.5 text-[15px] leading-6 text-ink-soft">Only the studio can see it until you share it.</p>
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => {
          const current = step === next;
          const Icon = step.done ? Check : step.icon;
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={step.onOpen}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "group flex h-full w-full items-center gap-3.5 rounded-xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 focus-visible:ring-offset-2 focus-visible:ring-offset-paper",
                  current ? "border-trumi-ink bg-trumi-ink text-white hover:bg-black" : "border-hairline bg-white text-trumi-ink hover:border-trumi-ink",
                )}
              >
                <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", current ? "bg-trumi-red text-white" : step.done ? "bg-trumi-ink text-white" : "bg-stone")}>
                  <Icon size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold leading-5">
                    <span className="sr-only">
                      Step {index + 1} of {steps.length}
                      {step.done ? ", done" : ""}:{" "}
                    </span>
                    {step.title}
                  </span>
                  <span className={cn("mt-0.5 block text-[13px] leading-5", current ? "text-white/80" : "text-ink-soft")}>
                    {step.text}
                    {step.optional && !step.done && <span className="sr-only"> (optional)</span>}
                  </span>
                </span>
                {current && <ArrowRight size={17} className="shrink-0 transition group-hover:translate-x-1" />}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
