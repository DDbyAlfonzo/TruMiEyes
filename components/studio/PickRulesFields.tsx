import { toDateInput } from "../../lib/dueDate";
import { MAX_PHOTO_LIMIT } from "../../lib/photoLimit";
import { Field, Switch } from "./ui";

/** Form values, so numbers and the date are text ("" for none). */
export type PickRulesForm = { photoMinimum: string; photoLimit: string; dueDate: string; remindClient: boolean };

export const NO_PICK_RULES: PickRulesForm = { photoMinimum: "", photoLimit: "", dueDate: "", remindClient: true };

/** The last day the client can open the gallery. */
export function CloseDateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field
      label="Close the gallery after (optional)"
      type="date"
      min={toDateInput(new Date())}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      hint="They're told a week before. After this day they can't open it, but your photos are kept."
    />
  );
}

/** How many photos the client picks and by when. Shared by "new gallery" and "edit gallery". */
export function PickRulesFields({ value, onChange }: { value: PickRulesForm; onChange: (value: PickRulesForm) => void }) {
  const set = (changes: Partial<PickRulesForm>) => onChange({ ...value, ...changes });
  const number = { type: "number", inputMode: "numeric" as const, min: 1, max: MAX_PHOTO_LIMIT, step: 1 };
  return (
    <fieldset className="space-y-5 rounded-xl border border-hairline bg-white p-4 md:p-5">
      <legend className="sr-only">What the client needs to choose</legend>
      <div className="!mt-0">
        <p className="text-sm font-semibold text-trumi-ink" aria-hidden="true">
          What they need to choose (optional)
        </p>
        <p className="mt-1 text-[13px] leading-5 text-ink-soft">For a 40-photo book, put 40 in both boxes.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fewest photos" {...number} value={value.photoMinimum} onChange={(event) => set({ photoMinimum: event.target.value })} placeholder="Any" />
        <Field label="Most photos" {...number} value={value.photoLimit} onChange={(event) => set({ photoLimit: event.target.value })} placeholder="No limit" />
      </div>
      <Field label="Choose by" type="date" min={toDateInput(new Date())} value={value.dueDate} onChange={(event) => set({ dueDate: event.target.value })} />
      {value.dueDate && (
        <div>
          <Switch label="Remind them automatically" checked={value.remindClient} onChange={(remindClient) => set({ remindClient })} />
          <p className="text-[13px] leading-5 text-ink-soft">They get a message 3 days before and on the last day. It stops once they send their selection.</p>
        </div>
      )}
    </fieldset>
  );
}
