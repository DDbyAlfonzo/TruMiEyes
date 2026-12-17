import { FormEvent, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { MAX_SECTION_TITLE, type SectionInfo } from "../../lib/sections";
import { Field, Modal, StudioButton } from "./ui";

type Props = {
  /** Missing when adding a new one. */
  section?: SectionInfo;
  first?: boolean;
  last?: boolean;
  busy: boolean;
  onSave: (title: string) => void;
  onMove?: (by: -1 | 1) => void;
  onDelete?: () => void;
  onClose: () => void;
};

export function SectionDialog({ section, first, last, busy, onSave, onMove, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(section?.title || "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(title.trim());
  };
  return (
    <Modal title={section ? "Edit section" : "New section"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-6">
        <Field label="Section name" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Ceremony" maxLength={MAX_SECTION_TITLE} required autoFocus />
        {section && onMove && (
          <div className="flex gap-2">
            <StudioButton className="flex-1" onClick={() => onMove(-1)} disabled={busy || first}>
              <ArrowUp size={16} /> Move up
            </StudioButton>
            <StudioButton className="flex-1" onClick={() => onMove(1)} disabled={busy || last}>
              <ArrowDown size={16} /> Move down
            </StudioButton>
          </div>
        )}
        {section && <p className="text-[15px] leading-6 text-ink-soft">Deleting a section keeps its photos. They move to “More photos”.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-5">
          {section && onDelete ? (
            <StudioButton look="danger" onClick={onDelete} disabled={busy}>
              <Trash2 size={16} /> Delete section
            </StudioButton>
          ) : (
            <StudioButton onClick={onClose}>Cancel</StudioButton>
          )}
          <StudioButton type="submit" look="primary" disabled={busy || !title.trim()}>
            {busy ? "Saving…" : section ? "Save name" : "Add section"}
          </StudioButton>
        </div>
      </form>
    </Modal>
  );
}
