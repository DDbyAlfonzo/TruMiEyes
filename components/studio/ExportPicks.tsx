import { useState } from "react";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { exportFileName, hasSpaces, lightroomList, picksCsv, type PickRow } from "../../lib/exportPicks";
import { Modal, StudioButton } from "./ui";

/** Gets the client's picks out of the gallery and into editing software. */
export function ExportPicks({ title, picks, onClose }: { title: string; picks: PickRow[]; onClose: () => void }) {
  const [shown, setShown] = useState(false);
  const list = lightroomList(picks);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(list);
      toast.success(`${picks.length} ${picks.length === 1 ? "name" : "names"} copied.`);
    } catch {
      // Some browsers block copying; show the list so it can be copied by hand.
      setShown(true);
      toast.error("Couldn't copy. Select the list below and copy it yourself.");
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([picksCsv(picks)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName(title);
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <Modal title={`Export ${picks.length} ${picks.length === 1 ? "pick" : "picks"}`} onClose={onClose}>
      <div className="space-y-7">
        <section>
          <h3 className="text-base font-semibold text-trumi-ink">Find them in Lightroom Classic</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[15px] leading-6 text-ink-soft">
            <li>Copy the names.</li>
            <li>In the Library, open the filter bar and choose Text.</li>
            <li>Set it to Filename and Contains, then paste.</li>
          </ol>
          {hasSpaces(picks) && <p className="mt-3 rounded-xl bg-stone p-3.5 text-[15px] leading-6 text-trumi-ink">Some names have spaces, so Lightroom may show a few extra photos. Use the list below to check.</p>}
          <StudioButton look="primary" className="mt-4 w-full" onClick={copy}>
            <Copy size={16} /> Copy names for Lightroom
          </StudioButton>
          {shown && <textarea readOnly value={list} rows={4} aria-label="Photo names" onFocus={(event) => event.target.select()} className="mt-3 w-full rounded-xl border border-hairline bg-white p-3 text-[15px]" />}
        </section>
        <section className="border-t border-hairline pt-6">
          <h3 className="text-base font-semibold text-trumi-ink">Keep a list</h3>
          <p className="mt-1 text-[15px] leading-6 text-ink-soft">A spreadsheet with each photo's name, section, label and comments.</p>
          <StudioButton className="mt-4 w-full" onClick={download}>
            <Download size={16} /> Download list
          </StudioButton>
        </section>
      </div>
    </Modal>
  );
}
