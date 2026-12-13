// Breadcrumb — the trail above nested screens. The last item is the current page and never a link.

import Link from "next/link";

export type Crumb = { label: string; href?: string };

export function Breadcrumb({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-[var(--brand-gray)]">
      <ol className="flex min-w-0 flex-wrap items-center gap-1">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            // A crumb can be a project name or task title of up to 200 characters with no spaces:
            // it wraps anywhere instead of pushing the page sideways.
            <li key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-1">
              {item.href && !last ? (
                <Link href={item.href} className="relative min-w-0 break-words [overflow-wrap:anywhere] text-[var(--brand-primary)] after:absolute after:inset-x-0 after:-inset-y-3.5 after:content-[''] hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span
                  className={`min-w-0 break-words [overflow-wrap:anywhere] ${last ? "text-[var(--brand-text)]" : ""}`}
                >
                  {item.label}
                </span>
              )}
              {last ? null : <span aria-hidden="true">/</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
