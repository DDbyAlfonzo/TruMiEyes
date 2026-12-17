import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { ACCEPT_ATTRIBUTE, MAX_UPLOAD_MB } from "../lib/uploadRules";
import { cn } from "../lib/utils";

type PhotoDropzoneProps = {
  title: string;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
  maxMb?: number;
};

/** Tap to choose or drop photos. Shared by the studio and the client gallery. */
export function PhotoDropzone({ title, onFiles, disabled, compact, className, maxMb = MAX_UPLOAD_MB }: PhotoDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (!disabled) onFiles(Array.from(event.dataTransfer.files));
      }}
      className={className}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="photo-input"
        onChange={(event) => {
          onFiles(Array.from(event.target.files || []));
          event.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 disabled:opacity-60",
          compact ? "px-4 py-6" : "px-6 py-14",
          over ? "border-trumi-ink bg-stone" : "border-ink-soft/40 bg-white hover:border-trumi-ink",
        )}
      >
        <ImagePlus size={22} className="text-trumi-ink" aria-hidden="true" />
        <span className="text-[15px] font-semibold text-trumi-ink">{title}</span>
        <span className="text-[13px] text-ink-soft">JPG, PNG, WebP or HEIC, up to {maxMb} MB each</span>
      </button>
    </div>
  );
}
