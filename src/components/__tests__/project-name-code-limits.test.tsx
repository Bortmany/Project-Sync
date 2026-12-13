// @vitest-environment jsdom
//
// A long project name used to pass all three steps of New project and fail at the very end, sending
// the person back to step 1 with only "Invalid input" under Name (13 Dec 2026 overnight test). The
// code had the same hole: the server wants 2 to 20 characters, step 1 accepted anything.
//
// These render the REAL New project and Edit project dialogs and check the live counter, both
// messages, and the greyed-out Next with its reason — and that nothing typed is cut off.

import { useState, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ replace: () => undefined, refresh: () => undefined, push: () => undefined }),
}));

vi.mock("@/components/hooks/use-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDisciplines: () => ({ data: [], isPending: false, isError: false, refetch: () => undefined }),
  useUsers: () => ({ data: [], isPending: false, isError: false, refetch: () => undefined }),
}));

vi.mock("@/components/actions", () => ({
  createDisciplineTask: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  setExternalSignoffRequired: vi.fn(),
}));

import { NewProjectDialog } from "@/components/projects/new-project-dialog";
import { EditProjectDialog } from "@/components/projects/project-view";
import { AddDisciplineTaskDialog } from "@/components/tasks/main-task-view";
import type { MainTaskDTO } from "@/lib/zod-schemas";
import { ToastProvider } from "@/components/ui";
import type { ProjectDTO } from "@/lib/zod-schemas";

function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

let user: UserEvent;
beforeEach(() => {
  user = userEvent.setup();
});
afterEach(() => cleanup());

/** The name and the counter that sits beside its label ("37 / 200"). */
function nameBox() {
  const box = screen.getByLabelText("Name") as HTMLInputElement;
  const ids = (box.getAttribute("aria-describedby") ?? "").split(" ");
  const counter = ids.map((id) => document.getElementById(id)).find((el) => el?.id.endsWith("-counter"));
  return { box, counter: counter as HTMLElement };
}

async function pasteInto(box: HTMLInputElement, text: string) {
  await user.click(box);
  await user.paste(text);
}

function next() {
  return screen.getByRole("button", { name: "Next" }) as HTMLButtonElement;
}

function nextReason(): string {
  const id = next().getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent ?? "") : "";
}

describe("New project step 1: the name", () => {
  beforeEach(async () => {
    render(<NewProjectDialog open onClose={() => undefined} me={undefined} />, { wrapper: Providers });
    await pasteInto(screen.getByLabelText(/Code/) as HTMLInputElement, "PL-1");
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText(/Deadline/), { target: { value: "2027-06-30" } });
  });

  it("counts as you type, beside the label", async () => {
    const { box, counter } = nameBox();
    expect(counter.textContent).toBe("0 / 200");
    await pasteInto(box, "Pipeline tie-in");
    expect(counter.textContent).toBe("15 / 200");
    expect(counter.className).not.toContain("--status-blocked");
  });

  it("a pasted 250-character name: red counter, a message naming the limit and the length, grey Next with its reason", async () => {
    const { box, counter } = nameBox();
    await pasteInto(box, "x".repeat(250));
    // Nothing is cut off: the whole paste stays so the person can trim it themselves.
    expect(box.value).toHaveLength(250);
    expect(counter.textContent).toBe("250 / 200");
    expect(counter.className).toContain("--status-blocked");
    expect(screen.getByText("Project names can be up to 200 characters. This one is 250.")).toBeTruthy();
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(next().disabled).toBe(true);
    expect(nextReason()).toBe("Shorten the name to continue.");
    expect(screen.queryByText("Invalid input")).toBeNull();

    // A screen reader hears one steady sentence, not the counting line after every key.
    const visible = screen.getByText("Project names can be up to 200 characters. This one is 250.");
    expect(visible.getAttribute("role")).toBeNull();
    const alerts = () => screen.getAllByRole("alert").map((alert) => alert.textContent);
    expect(alerts()).toEqual(["Project names can be up to 200 characters. Shorten this one."]);
    await user.keyboard("xyz");
    expect(screen.getByText("Project names can be up to 200 characters. This one is 253.")).toBeTruthy();
    expect(alerts()).toEqual(["Project names can be up to 200 characters. Shorten this one."]);

    // Trimmed to exactly 200, Next works.
    fireEvent.change(box, { target: { value: "x".repeat(200) } });
    expect(counter.textContent).toBe("200 / 200");
    expect(counter.className).not.toContain("--status-blocked");
    expect(screen.queryByText(/Project names can be up to/)).toBeNull();
    expect(next().disabled).toBe(false);
  });
});

describe("New project step 1: the code", () => {
  beforeEach(async () => {
    render(<NewProjectDialog open onClose={() => undefined} me={undefined} />, { wrapper: Providers });
    await pasteInto(screen.getByLabelText("Name") as HTMLInputElement, "Pipeline");
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText(/Deadline/), { target: { value: "2027-06-30" } });
  });

  it("its hint says 2 to 20 characters", () => {
    expect(screen.getByText("Short code used in task lists and tags — 2 to 20 characters")).toBeTruthy();
  });

  it("a one-character code is stopped, with the 2-to-20 message once the box is left", async () => {
    const code = screen.getByLabelText(/Code/) as HTMLInputElement;
    await pasteInto(code, "a");
    expect(code.value).toBe("A");
    expect(next().disabled).toBe(true);
    expect(nextReason()).toBe("Make the code 2 to 20 characters to continue.");
    await user.tab();
    expect(screen.getByText("Project codes are 2 to 20 characters. This one is 1.")).toBeTruthy();
    expect(screen.queryByText("Invalid input")).toBeNull();
  });

  it("a 30-character code is stopped at once, and a 20-character one goes through", async () => {
    const code = screen.getByLabelText(/Code/) as HTMLInputElement;
    await pasteInto(code, "A".repeat(30));
    expect(code.value).toHaveLength(30);
    expect(screen.getByText("Project codes are 2 to 20 characters. This one is 30.")).toBeTruthy();
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Project codes are 2 to 20 characters. Change this one.",
    ]);
    expect(next().disabled).toBe(true);
    expect(nextReason()).toBe("Make the code 2 to 20 characters to continue.");

    fireEvent.change(code, { target: { value: "A".repeat(20) } });
    expect(screen.queryByText(/Project codes are 2 to 20/)).toBeNull();
    expect(next().disabled).toBe(false);
  });
});

describe("Edit project: the same counter and message for Name", () => {
  const PROJECT = {
    id: "pr-1",
    name: "Train 5 expansion",
    code: "LNG-T5",
    description: "",
    status: "ACTIVE",
    startDate: null,
    targetDate: null,
    externalSignoffRequired: true,
  } as unknown as ProjectDTO;

  it("counts, turns red past 200, says the limit, and greys Save", async () => {
    render(<EditProjectDialog project={PROJECT} open onClose={() => undefined} />, { wrapper: Providers });
    const { box, counter } = nameBox();
    expect(counter.textContent).toBe("17 / 200");
    fireEvent.change(box, { target: { value: "y".repeat(213) } });
    expect(counter.textContent).toBe("213 / 200");
    expect(counter.className).toContain("--status-blocked");
    expect(screen.getByText("Project names can be up to 200 characters. This one is 213.")).toBeTruthy();
    const save = screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    // The grey Save says why, tied to the button as New project's Next does.
    const reasonId = save.getAttribute("aria-describedby");
    expect(reasonId && document.getElementById(reasonId)?.textContent).toBe("Shorten the name to continue.");
    expect(screen.queryByText("Invalid input")).toBeNull();
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Project names can be up to 200 characters. Shorten this one.",
    ]);
  });

  it("Save has no reason line while the name fits", () => {
    render(<EditProjectDialog project={PROJECT} open onClose={() => undefined} />, { wrapper: Providers });
    expect(screen.getByRole("button", { name: "Save changes" }).getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText("Shorten the name to continue.")).toBeNull();
  });

  it("any other error on the form still announces itself as before", () => {
    render(<EditProjectDialog project={PROJECT} open onClose={() => undefined} />, { wrapper: Providers });
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2027-03-31" } });
    fireEvent.change(screen.getByLabelText(/Deadline/), { target: { value: "2027-01-01" } });
    expect(screen.getByText("Deadline can't be before the start date.").getAttribute("role")).toBe("alert");
  });
});

describe("Add a discipline task: an over-long pre-filled title is said at once", () => {
  const DISCIPLINE = "Instrumentation and Control Systems"; // 35 + " — " = 38 in front
  const TASK = {
    id: "mt-1",
    projectId: "pr-1",
    title: "m".repeat(175), // so the pre-filled title is 213 characters
    priority: "MEDIUM",
    deadline: new Date("2027-03-31T00:00:00.000Z"),
  } as unknown as MainTaskDTO;
  const WITH_DISCIPLINE = {
    id: "pr-1",
    members: [],
    disciplines: [{ id: "pd-1", disciplineId: "d-inst", name: DISCIPLINE, code: "INST", colorHex: "#1F6FEB" }],
  } as unknown as ProjectDTO;

  it("counter, message with the limit and length, grey Add with its reason, one steady announcement; trimming enables Add", async () => {
    render(<AddDisciplineTaskDialog task={TASK} project={WITH_DISCIPLINE} open onClose={() => undefined} />, {
      wrapper: Providers,
    });
    await user.selectOptions(screen.getByLabelText("Discipline"), "d-inst");
    const title = screen.getByLabelText("Title") as HTMLInputElement;
    // Nothing is cut off.
    expect(title.value).toHaveLength(213);
    const ids = (title.getAttribute("aria-describedby") ?? "").split(" ");
    const counter = ids.map((id) => document.getElementById(id)).find((el) => el?.id.endsWith("-counter"));
    expect(counter?.textContent).toBe("213 / 200");
    expect(counter?.className).toContain("--status-blocked");
    const sentence = screen.getByText("Discipline task titles can be up to 200 characters. This one is 213.");
    expect(sentence.getAttribute("role")).toBeNull();
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Discipline task titles can be up to 200 characters. Shorten this one.",
    ]);

    const add = screen.getByRole("button", { name: "Add task" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    const reasonId = add.getAttribute("aria-describedby");
    expect(reasonId && document.getElementById(reasonId)?.textContent).toBe("Shorten the title to continue.");

    fireEvent.change(title, { target: { value: "t".repeat(200) } });
    expect(screen.queryByText(/Discipline task titles can be up to/)).toBeNull();
    expect(add.disabled).toBe(false);
    expect(add.getAttribute("aria-describedby")).toBeNull();
  });
});
