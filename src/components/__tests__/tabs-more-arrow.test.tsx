// @vitest-environment jsdom
//
// The tab strip on a phone: when some tabs sit off the right edge (a project's Team and Activity
// at 360 px), a visible "Show more tabs" arrow appears beside the strip and scrolls it along; on a
// wide screen where every tab fits there is no arrow at all (November 2026 test sweep).

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Tabs } from "@/components/ui/tabs";

const ITEMS = ["Tasks", "Gantt", "Documents", "Team", "Activity"].map((label) => ({
  id: label.toLowerCase(),
  label,
  content: null,
}));

// jsdom has no layout, so the strip's widths are set by hand before the component measures them.
function fakeStripWidths(visible: number, total: number) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.getAttribute("role") === "tablist" ? visible : 0;
  });
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.getAttribute("role") === "tablist" ? total : 0;
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("tab strip 'more tabs' arrow", () => {
  it("shows an arrow when tabs are hidden off the right edge, and it scrolls the strip", async () => {
    fakeStripWidths(300, 420);
    const scrollBy = vi.fn();
    HTMLElement.prototype.scrollBy = scrollBy;
    render(<Tabs items={ITEMS} />);

    const arrow = await screen.findByRole("button", { name: "Show more tabs" });
    await userEvent.click(arrow);
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: expect.any(Number) }));
    expect(scrollBy.mock.calls[0][0].left).toBeGreaterThan(0);

    // Scrolled to the end: the arrow goes away.
    const strip = screen.getByRole("tablist");
    act(() => {
      strip.scrollLeft = 120;
      strip.dispatchEvent(new Event("scroll"));
    });
    expect(screen.queryByRole("button", { name: "Show more tabs" })).toBeNull();
  });

  it("shows no arrow when every tab fits", () => {
    fakeStripWidths(800, 420);
    render(<Tabs items={ITEMS} />);
    expect(screen.queryByRole("button", { name: "Show more tabs" })).toBeNull();
    expect(screen.getAllByRole("tab")).toHaveLength(5);
  });
});
