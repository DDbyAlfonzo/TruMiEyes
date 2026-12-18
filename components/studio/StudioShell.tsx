import { useEffect, useRef, useState, type ReactNode } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { LogOut, Settings } from "lucide-react";
import { signOut, useSession } from "next-auth/react";
import { useAppPaths } from "../../lib/appPaths";
import { BOOKLETS_ENABLED } from "../../lib/features";
import { clearPrivateCache } from "../../lib/pwa";
import { cn } from "../../lib/utils";
import { NotificationBell } from "../NotificationBell";
import { AccountSwitcher } from "./AccountSwitcher";
import { IdleSignOut } from "./IdleSignOut";
import { Logo } from "../Logo";

type StudioShellProps = { title: string; children: ReactNode };

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40";

/** The studio's frame: same light paper surface and sticky header as the client gallery. */
export function StudioShell({ title, children }: StudioShellProps) {
  const { data: session } = useSession();
  const { admin, login } = useAppPaths();
  const { asPath } = useRouter();
  const [menuOpened, setMenuOpened] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const initial = (session?.user?.name || session?.user?.email || "T").trim()[0]?.toUpperCase();
  const path = asPath.split(/[?#]/)[0];

  const nav = [
    { href: admin, label: "Galleries", active: path === admin || path.startsWith(`${admin}/projects`) },
    ...(BOOKLETS_ENABLED ? [{ href: `${admin}/layouts`, label: "Booklets", active: path.startsWith(`${admin}/layouts`) }] : []),
    { href: `${admin}/users`, label: "Users", active: path.startsWith(`${admin}/users`) },
  ];

  useEffect(() => {
    const close = (event: Event) => {
      const menu = menuRef.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <div className="gallery-theme min-h-screen">
      <Head>
        <title>{`${title} | TruMiEyes Studio`}</title>
        <meta name="theme-color" content="#FAFAF8" />
      </Head>
      <header className="sticky top-0 z-40 border-b border-hairline bg-paper/95 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-2 px-4 md:gap-3 md:px-10">
          <Link href={admin} aria-label="TruMiEyes Studio" className={cn("flex min-h-11 shrink-0 items-center rounded", FOCUS)}>
            <Logo alt="" className="w-[84px] sm:w-[96px] md:w-[116px]" />
          </Link>
          <nav aria-label="Studio" className="flex min-w-0 items-center sm:gap-1 md:ml-8 md:mr-auto">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "inline-flex h-11 items-center rounded-full px-2 text-sm transition sm:px-3 md:px-4",
                  FOCUS,
                  item.active ? "font-semibold text-trumi-ink underline decoration-trumi-red decoration-2 underline-offset-8" : "text-ink-soft hover:text-trumi-ink",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex shrink-0 items-center">
          <NotificationBell base={admin} />
          <details ref={menuRef} className="relative shrink-0" onToggle={(event) => event.currentTarget.open && setMenuOpened(true)}>
            <summary
              aria-label="Account"
              className={cn("flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-full [&::-webkit-details-marker]:hidden", FOCUS)}
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-trumi-ink text-sm font-semibold text-white">{initial}</span>
            </summary>
            <div className="absolute right-0 top-12 w-72 rounded-2xl border border-hairline bg-white p-2 shadow-[0_20px_50px_rgba(35,31,32,0.14)]">
              <div className="border-b border-hairline px-3 py-3">
                <p className="truncate text-sm font-semibold text-trumi-ink">{session?.user?.name || "Your account"}</p>
                <p className="mt-0.5 truncate text-[13px] text-ink-soft">{session?.user?.email}</p>
              </div>
              {menuOpened && <AccountSwitcher home={admin} login={login} />}
              <Link href={`${admin}/settings`} className={cn("mt-1 flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-trumi-ink hover:bg-paper", FOCUS)}>
                <Settings size={16} /> Your account
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await clearPrivateCache();
                  signOut({ callbackUrl: login });
                }}
                className={cn("flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-trumi-ink hover:bg-paper", FOCUS)}
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          </details>
          </div>
        </div>
      </header>
      {children}
      <IdleSignOut login={login} />
    </div>
  );
}

export function StudioHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-5">
      <h1 className="min-w-0 break-words font-display text-5xl font-extralight leading-none text-trumi-ink md:text-7xl">{title}</h1>
      {children}
    </div>
  );
}
