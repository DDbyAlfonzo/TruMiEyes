import { useId } from "react";
import { cn } from "../../lib/utils";
import { MAX_LOCATION, SHOOT_TYPES } from "../../lib/shoots";
import { Field, selectClass } from "./ui";

/** Form values: "" for none. */
export type ShootForm = { shootDate: string; shootType: string; location: string };

/** When, what and where. Shared by "new gallery" and "edit gallery". */
export function ShootFields({ value, onChange }: { value: ShootForm; onChange: (value: ShootForm) => void }) {
  const id = useId();
  const set = (changes: Partial<ShootForm>) => onChange({ ...value, ...changes });
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Date of the shoot" type="date" value={value.shootDate} onChange={(event) => set({ shootDate: event.target.value })} />
        <div>
          <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-trumi-ink">
            Type
          </label>
          <select id={id} value={value.shootType} onChange={(event) => set({ shootType: event.target.value })} className={cn(selectClass, "h-12")}>
            <option value="">Choose a type</option>
            {SHOOT_TYPES.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </div>
      </div>
      <Field label="Location" value={value.location} onChange={(event) => set({ location: event.target.value })} placeholder="e.g. Florida Lake" maxLength={MAX_LOCATION} />
    </div>
  );
}
