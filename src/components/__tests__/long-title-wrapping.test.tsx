// @vitest-environment jsdom
//
// A main-task title can be 162 characters with no spaces (the most a title can be with a long
// discipline name in front). The December 2026 browser re-test found two lines that still pushed
// the page sideways with one: the "Discipline progress" row on the main task page and the
// "Part of: <main task>" link on the discipline task page. These render the REAL pages and check
// that both lines — and the other places those pages print a title or name — wrap anywhere.
// Every other request the pages make is left pending, so only the page's own content is drawn.

import { useState, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ replace: () => undefined, refresh: () => undefined, push: () => undefined }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const LONG_TITLE = "T".repeat(162);
const LONG_DISCIPLINE = "D".repeat(60);
const ROW_TITLE = `${LONG_DISCIPLINE} — ${LONG_TITLE}`;

const ok = (data: unknown) => ({ data, isPending: false, isError: false, refetch: () => undefined });

const MAIN_TASK = {
  id: "mt-1",
  projectId: "pr-1",
  projectCode: "LNG-T5",
  phaseId: null,
  phaseName: null,
  title: LONG_TITLE,
  description: "",
  priority: "MEDIUM",
  startDate: null,
  deadline: new Date("2027-03-31T00:00:00.000Z"),
  status: "NOT_STARTED",
  effectiveStatus: "NOT_STARTED",
  statusOverride: null,
  overrideReason: null,
  overriddenByName: null,
  overriddenAt: null,
  progressPct: 0,
  isOverdue: false,
  ownerId: null,
  ownerName: null,
  createdById: "u-1",
  createdByName: "Aisha Al Balushi",
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  disciplineSummary: [
    {
      disciplineTaskId: "dt-1",
      title: ROW_TITLE,
      assigneeId: "u-1",
      assigneeName: "Aisha Al Balushi",
      assigneeCompanyName: null,
      deadline: new Date("2027-03-31T00:00:00.000Z"),
      isOverdue: false,
      disciplineId: "d-1",
      code: "DDD",
      colorHex: "#1F6FEB",
      status: "NOT_STARTED",
      requiredDocsTotal: 0,
      requiredDocsSatisfied: 0,
    },
  ],
  counts: { disciplineTasks: 1, completed: 0, documents: 0, comments: 0 },
};

const DISCIPLINE_TASK = {
  id: "dt-1",
  mainTaskId: "mt-1",
  mainTaskTitle: LONG_TITLE,
  projectId: "pr-1",
  projectCode: "LNG-T5",
  disciplineId: "d-1",
  disciplineCode: "DDD",
  disciplineName: LONG_DISCIPLINE,
  disciplineColorHex: "#1F6FEB",
  title: ROW_TITLE,
  description: null,
  assigneeId: "u-1",
  assigneeName: "Aisha Al Balushi",
  assigneeCompanyName: null,
  startDate: null,
  deadline: new Date("2027-03-31T00:00:00.000Z"),
  status: "NOT_STARTED",
  priority: "MEDIUM",
  isMandatory: true,
  isOverdue: false,
  completedAt: null,
  completedByName: null,
  sortOrder: 0,
  requiredDocuments: [],
  dependencies: [],
  blockers: [],
  canComplete: true,
  phaseLockedReason: null,
};

vi.mock("@/components/hooks/use-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMe: () =>
    ok({ id: "u-1", name: "Aisha Al Balushi", email: "aisha@example.com", role: "ENGINEER", disciplineId: null }),
  useMainTask: () => ok(MAIN_TASK),
  useDisciplineTask: () => ok(DISCIPLINE_TASK),
  useProject: () => ({ data: undefined, isPending: true, isError: false, refetch: () => undefined }),
  usePhases: () => ok([]),
}));

vi.mock("@/components/hooks/use-favorites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFavorites: () => ({ data: [], isPending: false, isError: false }),
}));

import { MainTaskView } from "@/components/tasks/main-task-view";
import { DisciplineTaskView } from "@/components/tasks/discipline-task-view";
import { ToastProvider } from "@/components/ui";

function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const WRAP = "[overflow-wrap:anywhere]";

/** True when the element, or the nearest box around it, breaks a long unbroken word. */
function wraps(element: Element | null): boolean {
  for (let node = element; node; node = node.parentElement) {
    if (node.className && typeof node.className === "string" && node.className.includes(WRAP)) return true;
  }
  return false;
}

describe("Long unbroken titles on the main task page", () => {
  it("the 'Discipline progress' row wraps, and so do the heading and breadcrumb", () => {
    render(<MainTaskView taskId="mt-1" />, { wrapper: Providers });
    const row = screen.getByText(ROW_TITLE);
    expect(row.className).toContain(WRAP);
    expect(row.className).toContain("min-w-0");
    expect(wraps(screen.getByRole("heading", { level: 1, name: LONG_TITLE }))).toBe(true);
    for (const crumb of screen.getAllByText(LONG_TITLE)) expect(wraps(crumb)).toBe(true);
  });
});

describe("Long unbroken titles on the discipline task page", () => {
  it("the 'Part of: <main task>' link wraps, and so do the discipline name and heading", () => {
    render(<DisciplineTaskView taskId="dt-1" />, { wrapper: Providers });
    const link = screen.getByRole("link", { name: `${LONG_TITLE} →` });
    expect(wraps(link)).toBe(true);
    const partOf = link.closest("p");
    expect(partOf?.className).toContain(WRAP);
    expect(partOf?.className).toContain("min-w-0");

    // The discipline is named in the breadcrumb and in the line above the title: both wrap.
    const disciplines = screen.getAllByText(LONG_DISCIPLINE);
    expect(disciplines).toHaveLength(2);
    for (const element of disciplines) {
      expect(element.className).toContain(WRAP);
      expect(element.className).toContain("min-w-0");
    }
    const header = disciplines.find((element) => element.parentElement?.tagName === "P");
    expect(header?.parentElement?.className).toContain("min-w-0");
    expect(wraps(screen.getByRole("heading", { level: 1, name: ROW_TITLE }))).toBe(true);
  });
});
