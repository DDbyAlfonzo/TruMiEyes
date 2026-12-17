import { FormEvent, useId, useState } from "react";
import { readApiJson } from "../../lib/clientApi";
import { cn } from "../../lib/utils";
import { StudioButton, fieldClass } from "./ui";

export type StudioComment = { id: string; message: string; createdAt: string; fromStudio: boolean };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-ZA", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });

/** A client's comments on one photo, with the studio's replies. */
export function CommentThread({
  photoId,
  clientName,
  comments,
  onReplied,
}: {
  photoId: string;
  clientName: string;
  comments: StudioComment[];
  onReplied: (comment: StudioComment) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const reply = async (event: FormEvent) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    setSending(true);
    setError("");
    try {
      const saved = await readApiJson<StudioComment>(
        await fetch("/api/admin/comments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photoId, message }) }),
        "Couldn't send your reply.",
      );
      onReplied(saved);
      setDraft("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't send your reply.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {comments.length > 0 && (
        <ul className="space-y-3">
          {comments.map((comment) => (
            <li key={comment.id} className={cn(comment.fromStudio && "border-l-2 border-trumi-red pl-3.5")}>
              <p className="text-[13px] text-ink-soft">
                <span className="font-semibold text-trumi-ink">{comment.fromStudio ? "You" : clientName}</span> · {when(comment.createdAt)}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-6 text-trumi-ink">{comment.message}</p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={reply}>
        <label htmlFor={id} className="sr-only">
          Reply to {clientName}
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id={id}
            rows={1}
            value={draft}
            maxLength={1000}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={comments.length > 0 ? `Reply to ${clientName}` : `Leave ${clientName} a note`}
            className={cn(fieldClass, "max-h-40 min-h-[44px] min-w-0 flex-1 resize-none py-2.5 leading-6 [field-sizing:content]")}
          />
          <StudioButton type="submit" look="ink" disabled={!draft.trim() || sending}>
            {sending ? "Sending…" : "Send"}
          </StudioButton>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-trumi-red-deep">
            {error}
          </p>
        )}
      </form>
    </div>
  );
}
