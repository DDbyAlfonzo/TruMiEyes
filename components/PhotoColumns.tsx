import { useEffect, useState, type ReactNode } from "react";
import { cn } from "../lib/utils";

const columnsFor = (width: number) => (width >= 1280 ? 4 : width >= 768 ? 3 : 2);

/**
 * Photo wall that reads left to right. CSS columns fill top to bottom, and Safari can stack a
 * small gallery in the first column and leave the rest of the screen empty.
 */
export function PhotoColumns<T>({ items, render, className }: { items: T[]; render: (item: T, index: number) => ReactNode; className?: string }) {
  const [count, setCount] = useState(2);

  useEffect(() => {
    const update = () => setCount(columnsFor(window.innerWidth));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return (
    <div className={cn("flex items-start gap-2 md:gap-3", className)}>
      {Array.from({ length: count }, (_, column) => (
        <div key={column} className="min-w-0 flex-1">
          {items.map((item, index) => (index % count === column ? render(item, index) : null))}
        </div>
      ))}
    </div>
  );
}
