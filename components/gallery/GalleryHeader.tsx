import Link from "next/link";
import { useState } from "react";
import { Check, Download, ImageUp, LogOut, Share2 } from "lucide-react";
import { signOut, useSession } from "next-auth/react";
import { useAppPaths } from "../../lib/appPaths";
import { clearPrivateCache } from "../../lib/pwa";
import { toast } from "sonner";
import { cn } from "../../lib/utils";
import { NotificationBell } from "../NotificationBell";
import { STUDIO_CONTACT_NAME } from "../../lib/studio";
import { Logo } from "../Logo";

type GalleryHeaderProps = {
  /** Public gallery link to share (only when the studio has created one). */
  shareUrl?: string | null;
  shareTitle?: string;
  onShared?: () => void;
  /** Opens the "send photos to the studio" sheet. */
  onSendPhotos?: () => void;
  /** Present only when the gallery has photos the client may download. */
  onDownloadAll?: () => void;
  downloading?: boolean;
  /** Picking photos to download is under way. */
  choosing?: boolean;
  className?: string;
};

const ACTION =
  "inline-flex h-11 min-w-[44px] items-center justify-center gap-2 rounded-full border border-hairline text-sm text-trumi-ink transition hover:border-trumi-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 disabled:opacity-60 lg:px-4";

export function GalleryHeader({ shareUrl, shareTitle, onShared, onSendPhotos, onDownloadAll, downloading, choosing, className }: GalleryHeaderProps) {
  const { data: session } = useSession();
  const { client, login } = useAppPaths();
  const [copied, setCopied] = useState(false);
  const initial = (session?.user?.name || session?.user?.email || "T").trim()[0]?.toUpperCase();

  const share = async () => {
    if (!shareUrl) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle || "TruMiEyes gallery", url: shareUrl });
        onShared?.();
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      onShared?.();
      setCopied(true);
      toast.success("Gallery link copied. Share the code separately.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Share sheet dismissed — nothing to do.
    }
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b border-hairline bg-paper/90 backdrop-blur-xl supports-[backdrop-filter]:bg-paper/80",
        className,
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 md:px-10">
        <Link href={client} aria-label="Your galleries" className="flex min-h-11 shrink-0 items-center">
          <Logo alt="" className="w-[96px] md:w-[116px]" />
        </Link>
        <div className="flex items-center gap-1.5 md:gap-2">
          {onSendPhotos && (
            <button type="button" onClick={onSendPhotos} aria-label={`Send photos to ${STUDIO_CONTACT_NAME}`} className={ACTION}>
              <ImageUp size={17} />
              <span className="hidden lg:inline">Send photos</span>
            </button>
          )}
          {onDownloadAll && (
            <button
              type="button"
              onClick={onDownloadAll}
              disabled={downloading}
              aria-label="Download photos"
              aria-pressed={choosing}
              className={cn(ACTION, choosing && "border-trumi-ink bg-trumi-ink text-white hover:border-trumi-ink")}
            >
              <Download size={17} />
              <span className="hidden lg:inline">{downloading ? "Preparing…" : "Download"}</span>
            </button>
          )}
          {shareUrl && (
            <button
              type="button"
              onClick={share}
              aria-label={copied ? "Link copied" : "Share gallery"}
              className={cn(ACTION, "hidden sm:inline-flex")}
            >
              {copied ? <Check size={16} /> : <Share2 size={16} />}
              <span className="hidden lg:inline">{copied ? "Copied" : "Share"}</span>
            </button>
          )}
          <NotificationBell />
          <details className="relative">
            <summary
              aria-label="Account"
              className="flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 [&::-webkit-details-marker]:hidden"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-trumi-ink text-sm font-semibold text-white">
                {initial}
              </span>
            </summary>
            <div className="absolute right-0 top-12 w-60 overflow-hidden rounded-2xl border border-hairline bg-white p-2 shadow-[0_20px_50px_rgba(35,31,32,0.14)]">
              <div className="border-b border-hairline px-3 py-3">
                <p className="truncate text-sm font-semibold text-trumi-ink">{session?.user?.name || "Your account"}</p>
                <p className="mt-0.5 truncate text-xs text-ink-soft">{session?.user?.email}</p>
              </div>
              <Link href={client} className="mt-1 flex h-11 items-center rounded-xl px-3 text-sm text-trumi-ink hover:bg-paper">
                All your galleries
              </Link>
              {shareUrl && (
                <button type="button" onClick={share} className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-trumi-ink hover:bg-paper sm:hidden">
                  <Share2 size={16} /> Share gallery
                </button>
              )}
              <Link href="/privacy" className="flex h-11 items-center rounded-xl px-3 text-sm text-trumi-ink hover:bg-paper">
                Privacy
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await clearPrivateCache();
                  signOut({ callbackUrl: login });
                }}
                className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-trumi-ink hover:bg-paper"
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
