import { useEffect, useState } from "react";
import { Check, UserPlus } from "lucide-react";
import { toast } from "sonner";
import type { AdminAccount } from "../../lib/adminAccounts";
import { readApiJson } from "../../lib/clientApi";
import { cn } from "../../lib/utils";

const ROW = "flex w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-trumi-ink hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trumi-red/40 disabled:opacity-60";

/** The admins signed in on this browser. Only loads once the account menu is open. */
export function AccountSwitcher({ home, login }: { home: string; login: string }) {
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [switching, setSwitching] = useState<string | null>(null);

  useEffect(() => {
    let here = true;
    fetch("/api/admin/accounts")
      .then((response) => readApiJson<AdminAccount[]>(response, ""))
      .then((list) => here && setAccounts(list))
      // The rest of the menu still works without the list.
      .catch(() => undefined);
    return () => {
      here = false;
    };
  }, []);

  const change = async (account: AdminAccount) => {
    setSwitching(account.id);
    try {
      await readApiJson(await fetch("/api/admin/accounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: account.id }) }), "Couldn't switch accounts.");
      // A fresh page, so nothing from the last account is left on screen.
      window.location.assign(home);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't switch accounts.");
      setSwitching(null);
    }
  };

  return (
    <div role="group" aria-label="Switch account" className="border-b border-hairline py-1">
      {accounts.length > 1 && (
        <>
          <p className="px-3 pb-1 pt-2 text-[13px] text-ink-soft">Switch account</p>
          <ul className="max-h-[240px] overflow-y-auto">
            {accounts.map((account) => (
              <li key={account.id}>
                <button type="button" onClick={() => change(account)} disabled={account.current || switching !== null} aria-current={account.current || undefined} className={cn(ROW, "min-h-[52px] py-1.5", account.current && "!opacity-100")}>
                  <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold", account.current ? "bg-trumi-ink text-white" : "bg-stone")}>
                    {(account.name || account.email).trim()[0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{account.name || account.email}</span>
                    {account.name && <span className="block truncate text-[13px] text-ink-soft">{switching === account.id ? "Switching…" : account.email}</span>}
                  </span>
                  {account.current && <Check size={16} className="shrink-0" aria-label="Signed in" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <a href={`${login}?add=1`} className={cn(ROW, "h-11 gap-2")}>
        <UserPlus size={16} /> {accounts.length > 1 ? "Add another account" : "Switch account"}
      </a>
    </div>
  );
}
