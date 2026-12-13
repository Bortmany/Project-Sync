// Tabs — a simple controlled/uncontrolled tab strip used by the task detail screens.
// Pass `activeId` (with `onChange`) when something outside the strip must be able to switch it —
// the project page's "Open the Team tab" in New main task does. Without it the strip keeps its own.

"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

export type TabItem = { id: string; label: string; content: ReactNode };

export function Tabs({
  items,
  initialId,
  activeId,
  onChange,
}: {
  items: TabItem[];
  initialId?: string;
  /** The selected tab, when the page holds that choice itself. */
  activeId?: string;
  onChange?: (id: string) => void;
}) {
  const [ownActive, setActive] = useState(initialId ?? items[0]?.id ?? "");
  const active = activeId ?? ownActive;
  const current = items.find((item) => item.id === active) ?? items[0];
  const stripRef = useRef<HTMLDivElement>(null);
  // True while some tabs sit off the right edge of a narrow screen. It drives the visible
  // "more tabs" arrow next to the strip, so nobody has to guess the strip scrolls sideways.
  const [moreToRight, setMoreToRight] = useState(false);

  const measure = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    setMoreToRight(strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    measure();
    strip.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(strip);
    return () => {
      strip.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [measure, items.length]);

  function showMoreTabs() {
    const strip = stripRef.current;
    if (!strip) return;
    strip.scrollBy?.({ left: Math.max(strip.clientWidth - 48, 80), behavior: "smooth" });
  }

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-stretch">
        {/* A soft fade on the right edge hints that the strip scrolls sideways on a narrow screen. */}
        <div className="relative min-w-0 flex-1">
          <div ref={stripRef} role="tablist" className="flex gap-1 overflow-x-auto border-b border-[var(--border)]">
            {items.map((item) => {
              const selected = item.id === current?.id;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  data-tab-id={item.id}
                  onClick={(event) => {
                    setActive(item.id);
                    onChange?.(item.id);
                    event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "nearest" });
                  }}
                  className={`-mb-px shrink-0 whitespace-nowrap min-h-11 border-b-2 px-3 py-2 text-sm font-semibold transition-colors sm:px-4 ${
                    selected
                      ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                      : "border-transparent text-[var(--brand-text)] hover:text-[var(--brand-ink)]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--page-bg)] to-transparent transition-opacity ${
              moreToRight ? "opacity-100" : "opacity-0"
            }`}
          />
        </div>
        {moreToRight ? (
          <button
            type="button"
            onClick={showMoreTabs}
            aria-label="Show more tabs"
            title="More tabs"
            className="flex min-h-11 w-11 shrink-0 items-center justify-center border-b border-[var(--border)] text-2xl leading-none font-semibold text-[var(--brand-primary)] hover:bg-white active:opacity-70"
          >
            <span aria-hidden="true">›</span>
          </button>
        ) : null}
      </div>
      <div role="tabpanel" className="min-w-0 pt-4">
        {current?.content}
      </div>
    </div>
  );
}
