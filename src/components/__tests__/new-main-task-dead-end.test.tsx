// @vitest-environment jsdom
//
// A project made by one person alone used to be a dead end (13 Dec 2026 overnight test): "New main
// task" showed every discipline unavailable and "Create main task" stayed grey with no reason given.
//
// These tests render the REAL project page and dialogs in a simulated browser and check:
// - with nobody in any discipline, New main task says so as soon as it opens, and its "Open the Team
//   tab" button closes the dialog (forgetting anything typed, exactly as Cancel does) and lands on Team;
// - a greyed-out "Create main task" always has a sentence beside it saying what is missing, tied to
//   the button for a screen reader;
// - New project's people step says the creator can carry on alone, and lets a project manager pick a
//   discipline for themselves (optional — leaving it empty still works);
// - the Team tab no longer greys out a project manager's Discipline box.

import { useState, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ replace: () => undefined, refresh: () => undefined, push: () => undefined }),
}));

const ME = {
  id: "u-1",
  name: "Aisha Al Balushi",
  email: "aisha@example.com",
  role: "PROJECT_MANAGER",
  disciplineId: null,
};

const member = (projectRole: string, disciplineId: string | null) => ({
  id: "pm-u-1",
  userId: "u-1",
  userName: "Aisha Al Balushi",
  userEmail: "aisha@example.com",
  projectRole,
  disciplineId,
  disciplineCode: disciplineId ? "MECH" : null,
});

const MECH = {
  id: "pd-1",
  disciplineId: "d-mech",
  name: "Mechanical",
  code: "MECH",
  colorHex: "#1F6FEB",
  leadId: null,
  leadName: null,
};

/** A project made by Aisha alone: she is its project manager and nobody holds a discipline. */
function soloProject(disciplineId: string | null = null) {
  return {
    id: "pr-1",
    name: "Train 5 expansion",
    code: "LNG-T5",
    description: "",
    status: "ACTIVE",
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    targetDate: new Date("2027-06-30T00:00:00.000Z"),
    externalSignoffRequired: true,
    progressPct: 0,
    counts: { mainTasks: 0, completed: 0, lateMain: 0, lateDiscipline: 0 },
    members: [member("PROJECT_MANAGER", disciplineId)],
    disciplines: [MECH],
  };
}

const state = vi.hoisted(() => ({ project: null as unknown }));

vi.mock("@/components/hooks/use-api", async (importOriginal) => {
  const ok = (data: unknown) => ({ data, isPending: false, isError: false, refetch: () => undefined });
  return {
    ...(await importOriginal<object>()),
    useMe: () => ok(ME),
    useProject: () => ok(state.project),
    useProjectMainTasks: () => ok([]),
    usePhases: () => ok([]),
    useDisciplines: () =>
      ok([{ id: "d-mech", code: "MECH", name: "Mechanical", colorHex: "#1F6FEB", sortOrder: 1 }]),
    useUsers: () => ok([]),
  };
});

vi.mock("@/components/hooks/use-favorites", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFavorites: () => ({ data: [], isPending: false, isError: false }),
}));

const actions = vi.hoisted(() => ({
  createMainTask: vi.fn(),
  createProject: vi.fn(),
  upsertMember: vi.fn(),
  addMember: vi.fn(),
  removeMember: vi.fn(),
  removeProjectDiscipline: vi.fn(),
  upsertProjectDiscipline: vi.fn(),
  toggleFavorite: vi.fn(),
  updateProject: vi.fn(),
  setExternalSignoffRequired: vi.fn(),
}));
vi.mock("@/components/actions", () => actions);

import { ProjectView } from "@/components/projects/project-view";
import { NewMainTaskDialog } from "@/components/tasks/new-main-task-dialog";
import { NewProjectDialog, teamRowProblem } from "@/components/projects/new-project-dialog";
import { ProjectTeamTab } from "@/components/projects/project-team-tab";
import { ToastProvider } from "@/components/ui";
import type { MeDTO } from "@/components/hooks/use-api";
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
  state.project = soloProject();
  for (const fn of Object.values(actions)) fn.mockReset();
  // Anything the page asks the network for (the export menu, the Ask button) answers quietly.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOTE =
  "Nobody is in a discipline on this project yet, so a main task can't be created. Add people in the Team tab first.";

function selectedTab(): string {
  const tab = screen.getAllByRole("tab").find((item) => item.getAttribute("aria-selected") === "true");
  return tab?.textContent ?? "";
}

describe("New main task on a project nobody holds a discipline on", () => {
  it("says so as soon as it opens, and 'Open the Team tab' lands on Team", async () => {
    render(<ProjectView projectId="pr-1" />, { wrapper: Providers });
    expect(selectedTab()).toBe("Tasks");

    await user.click(screen.getAllByRole("button", { name: "+ New main task" })[0]);
    const dialog = screen.getByRole("dialog", { name: /New main task/ });
    expect(within(dialog).getByText(NOTE)).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: "Open the Team tab" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(selectedTab()).toBe("Team");
    expect(screen.getByText("Disciplines on this project")).toBeTruthy();
    // Focus lands on the Team tab itself, never at the top of the page.
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Team" })),
    );
  });

  it("forgets anything typed, exactly as Cancel does", async () => {
    const onOpenTeam = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(
      <NewMainTaskDialog
        open
        onClose={onClose}
        onOpenTeam={onOpenTeam}
        project={state.project as ProjectDTO}
      />,
      { wrapper: Providers },
    );
    await user.click(screen.getByLabelText("Title"));
    await user.keyboard("Pump skid");
    await user.click(screen.getByRole("button", { name: "Open the Team tab" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenTeam).toHaveBeenCalledTimes(1);

    rerender(
      <NewMainTaskDialog open onClose={onClose} onOpenTeam={onOpenTeam} project={state.project as ProjectDTO} />,
    );
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("");
  });

  it("is not shown once somebody holds a discipline", () => {
    render(
      <NewMainTaskDialog
        open
        onClose={() => undefined}
        onOpenTeam={() => undefined}
        project={soloProject("d-mech") as unknown as ProjectDTO}
      />,
      { wrapper: Providers },
    );
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(screen.queryByRole("button", { name: "Open the Team tab" })).toBeNull();
  });
});

describe("A greyed-out 'Create main task' always says what is missing", () => {
  function renderDialog() {
    render(
      <NewMainTaskDialog
        open
        onClose={() => undefined}
        onOpenTeam={() => undefined}
        project={soloProject("d-mech") as unknown as ProjectDTO}
      />,
      { wrapper: Providers },
    );
    return screen.getByRole("button", { name: "Create main task" }) as HTMLButtonElement;
  }

  /** The sentences the button is described by, read the way a screen reader reaches them. */
  function reasonsFor(button: HTMLElement): string {
    const ids = button.getAttribute("aria-describedby") ?? "";
    return ids
      .split(" ")
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  }

  it("names each missing piece in turn, and the reasons go once everything is there", async () => {
    const create = renderDialog();
    expect(create.disabled).toBe(true);
    expect(reasonsFor(create)).toContain("Add a title to continue.");
    expect(reasonsFor(create)).toContain("Set a deadline to create this task — every main task needs one.");
    expect(reasonsFor(create)).toContain("Tick at least one discipline to continue.");

    await user.click(screen.getByLabelText("Title"));
    await user.keyboard("Pump skid");
    expect(reasonsFor(create)).not.toContain("Add a title");
    expect(create.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/^Deadline/), { target: { value: "2027-03-31" } });
    expect(reasonsFor(create)).not.toContain("Set a deadline");
    expect(reasonsFor(create)).toContain("Tick at least one discipline to continue.");
    expect(create.disabled).toBe(true);

    // The project manager holds Mechanical, so it can be ticked; then it needs an assignee.
    await user.click(screen.getByRole("checkbox", { name: /Mechanical/ }));
    expect(reasonsFor(create)).not.toContain("Tick at least one discipline");
    expect(reasonsFor(create)).toContain("Add an assignee for each selected discipline to continue.");
    expect(create.disabled).toBe(true);

    await user.selectOptions(screen.getByLabelText("Assignee"), "u-1");
    expect(create.disabled).toBe(false);
    expect(create.getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText(/to continue\./)).toBeNull();
  });

  it("a deadline before the start date is named too, and tied to the button", async () => {
    const create = renderDialog();
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2027-03-31" } });
    fireEvent.change(screen.getByLabelText(/^Deadline/), { target: { value: "2027-01-01" } });
    expect(create.disabled).toBe(true);
    expect(reasonsFor(create)).toContain("Move the deadline to the start date or later to continue.");
    fireEvent.change(screen.getByLabelText(/^Deadline/), { target: { value: "2027-03-31" } });
    expect(reasonsFor(create)).not.toContain("Move the deadline");
  });

  it("a project manager holding a discipline can assign the task to themselves and create it", async () => {
    actions.createMainTask.mockResolvedValue({ ok: true, data: { id: "mt-1" } });
    const create = renderDialog();
    await user.click(screen.getByLabelText("Title"));
    await user.keyboard("Pump skid");
    fireEvent.change(screen.getByLabelText(/^Deadline/), { target: { value: "2027-03-31" } });
    await user.click(screen.getByRole("checkbox", { name: /Mechanical/ }));
    await user.selectOptions(screen.getByLabelText("Assignee"), "u-1");
    await user.click(create);
    expect(actions.createMainTask).toHaveBeenCalledTimes(1);
    const sent = actions.createMainTask.mock.calls[0][0];
    expect(sent.disciplineTasks).toHaveLength(1);
    expect(sent.disciplineTasks[0]).toMatchObject({ disciplineId: "d-mech", assigneeId: "u-1" });
  });
});

describe("A main task title that is too long once a discipline name is put in front", () => {
  // 35 characters, so each discipline task "<name> — <title>" leaves 200 - 38 = 162 for the title.
  const LONG = "Instrumentation and Control Systems";
  function longDisciplineProject() {
    return {
      ...soloProject("d-inst"),
      members: [{ ...member("PROJECT_MANAGER", "d-inst"), disciplineCode: "INST" }],
      disciplines: [{ ...MECH, id: "pd-2", disciplineId: "d-inst", name: LONG, code: "INST" }],
    } as unknown as ProjectDTO;
  }

  async function fillAllButTitle() {
    fireEvent.change(screen.getByLabelText(/^Deadline/), { target: { value: "2027-03-31" } });
    await user.click(screen.getByRole("checkbox", { name: new RegExp(LONG) }));
    await user.selectOptions(screen.getByLabelText("Assignee"), "u-1");
  }

  function reasonsFor(button: HTMLElement): string {
    return (button.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  }

  it("says how long the title can be, greys Create with a reason, and trimming it enables Create", async () => {
    actions.createMainTask.mockResolvedValue({ ok: true, data: { id: "mt-1" } });
    render(
      <NewMainTaskDialog open onClose={() => undefined} onOpenTeam={() => undefined} project={longDisciplineProject()} />,
      { wrapper: Providers },
    );
    await fillAllButTitle();
    const title = screen.getByLabelText("Title") as HTMLInputElement;
    await user.click(title);
    await user.paste("t".repeat(190));
    // Nothing is cut off.
    expect(title.value).toHaveLength(190);

    const sentence = `With "${LONG}" added in front, this title can be up to 162 characters. This one is 190.`;
    expect(screen.getByText(sentence)).toBeTruthy();
    expect(title.getAttribute("aria-invalid")).toBe("true");
    const create = screen.getByRole("button", { name: "Create main task" }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    expect(reasonsFor(create)).toContain("Shorten the title to continue.");

    // A screen reader hears one steady sentence, not the counting line after every key.
    const steady = [`With "${LONG}" added in front, this title is too long. Shorten it.`];
    expect(screen.getByText(sentence).getAttribute("role")).toBeNull();
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual(steady);
    await user.keyboard("u");
    expect(screen.getByText(/This one is 191\./)).toBeTruthy();
    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual(steady);

    // Trimmed to exactly 162, the combined title is 200 and Create works.
    fireEvent.change(title, { target: { value: "t".repeat(162) } });
    expect(screen.queryByText(/added in front/)).toBeNull();
    expect(create.disabled).toBe(false);
    await user.click(create);
    expect(actions.createMainTask.mock.calls[0][0].disciplineTasks[0].title).toHaveLength(200);
  });

  it("if the server still refuses a discipline task's title, the plain sentence shows under Title, not the generic failure", async () => {
    actions.createMainTask.mockResolvedValue({
      ok: false,
      error: "Please check the highlighted fields.",
      fieldErrors: { "disciplineTasks.0.title": ["Keep this to 200 characters or fewer."] },
    });
    render(
      <NewMainTaskDialog open onClose={() => undefined} onOpenTeam={() => undefined} project={longDisciplineProject()} />,
      { wrapper: Providers },
    );
    await fillAllButTitle();
    await user.click(screen.getByLabelText("Title"));
    await user.keyboard("Pump skid");
    await user.click(screen.getByRole("button", { name: "Create main task" }));
    expect(
      await screen.findByText(
        "With a discipline name added in front, this title is too long. Shorten the title to continue.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Couldn't create this task. Try again.")).toBeNull();
    expect(screen.getByLabelText("Title").getAttribute("aria-invalid")).toBe("true");
    // The button stays grey until the title changes, so the same refusal is not sent again.
    const create = screen.getByRole("button", { name: "Create main task" }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    expect(reasonsFor(create)).toContain("Shorten the title to continue.");
    // Changing the title takes the refusal away.
    await user.keyboard("s");
    expect(screen.queryByText(/With a discipline name added in front/)).toBeNull();
    expect(create.disabled).toBe(false);
  });

  it("ticking or unticking a discipline also takes the refusal away", async () => {
    actions.createMainTask.mockResolvedValue({
      ok: false,
      error: "Please check the highlighted fields.",
      fieldErrors: { "disciplineTasks.0.title": ["Keep this to 200 characters or fewer."] },
    });
    render(
      <NewMainTaskDialog open onClose={() => undefined} onOpenTeam={() => undefined} project={longDisciplineProject()} />,
      { wrapper: Providers },
    );
    await fillAllButTitle();
    await user.click(screen.getByLabelText("Title"));
    await user.keyboard("Pump skid");
    await user.click(screen.getByRole("button", { name: "Create main task" }));
    expect(await screen.findByText(/With a discipline name added in front/)).toBeTruthy();
    const create = screen.getByRole("button", { name: "Create main task" }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);

    await user.click(screen.getByRole("checkbox", { name: new RegExp(LONG) })); // unticked
    expect(screen.queryByText(/With a discipline name added in front/)).toBeNull();
    expect(screen.queryByText("Couldn't create this task. Try again.")).toBeNull();
    expect(reasonsFor(create)).not.toContain("Shorten the title");
  });

  it("a second problem in the same refusal keeps the general banner", async () => {
    actions.createMainTask.mockResolvedValue({
      ok: false,
      error: "Please check the highlighted fields.",
      fieldErrors: {
        "disciplineTasks.0.title": ["Keep this to 200 characters or fewer."],
        "disciplineTasks.0.requiredDocuments.0.name": ["Keep this to 200 characters or fewer."],
      },
    });
    render(
      <NewMainTaskDialog open onClose={() => undefined} onOpenTeam={() => undefined} project={longDisciplineProject()} />,
      { wrapper: Providers },
    );
    await fillAllButTitle();
    await user.click(screen.getByLabelText("Title"));
    await user.keyboard("Pump skid");
    await user.click(screen.getByRole("button", { name: "Create main task" }));
    expect(
      await screen.findByText(
        "With a discipline name added in front, this title is too long. Shorten the title to continue.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Couldn't create this task. Try again.")).toBeTruthy();
    // Fixing the title does not hide the other problem's banner.
    await user.keyboard("s");
    expect(screen.getByText("Couldn't create this task. Try again.")).toBeTruthy();
  });
});

describe("A 200-character name with no spaces never pushes the page or the dialog sideways", () => {
  const WRAP = "[overflow-wrap:anywhere]";
  const LONG_NAME = "Z".repeat(200);

  it("the project heading, the breadcrumb and New main task's title all wrap; Close stays in the header", async () => {
    state.project = { ...soloProject(), name: LONG_NAME };
    render(<ProjectView projectId="pr-1" />, { wrapper: Providers });

    const heading = screen.getByRole("heading", { level: 1, name: LONG_NAME });
    expect(heading.className).toContain(WRAP);
    expect(heading.className).toContain("min-w-0");

    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    const crumb = within(crumbs).getByText(LONG_NAME);
    expect(crumb.className).toContain(WRAP);
    expect(crumb.className).toContain("min-w-0");
    expect(crumb.closest("li")?.className).toContain("min-w-0");

    await user.click(screen.getAllByRole("button", { name: "+ New main task" })[0]);
    const dialog = screen.getByRole("dialog", { name: new RegExp(LONG_NAME) });
    const title = within(dialog).getByRole("heading", { level: 2 });
    expect(title.textContent).toBe(`New main task — ${LONG_NAME}`);
    expect(title.className).toContain(WRAP);
    expect(title.className).toContain("min-w-0");
    expect(title.className).toContain("flex-1");
    // The close button sits beside the title in the same header and never shrinks away.
    const close = within(dialog).getByRole("button", { name: "Close" });
    expect(close.parentElement).toBe(title.parentElement);
    expect(close.className).toContain("shrink-0");
  });

  it("the 'titles default to' hint wraps a long unbroken title", async () => {
    render(
      <NewMainTaskDialog open onClose={() => undefined} onOpenTeam={() => undefined} project={state.project as ProjectDTO} />,
      { wrapper: Providers },
    );
    await user.click(screen.getByLabelText("Title"));
    await user.paste("T".repeat(150));
    expect(screen.getByText(/Discipline task titles default to/).className).toContain(WRAP);
  });
});

describe("A person's row naming a discipline the project no longer runs", () => {
  const colleague = { id: "u-2", name: "Salma", email: "s@example.com", role: "ENGINEER" as const, disciplineId: null };

  it("counts as unfinished — Create project stays grey with a reason, for a manager too", () => {
    const reason =
      "This discipline isn't on the project any more. Choose another, or tick it again in the previous step.";
    expect(teamRowProblem({ user: colleague, projectRole: "ENGINEER", disciplineId: "d-gone" }, ["d-mech"])).toBe(reason);
    expect(
      teamRowProblem({ user: colleague, projectRole: "PROJECT_MANAGER", disciplineId: "d-gone" }, ["d-mech"]),
    ).toBe(reason);
  });

  it("a ticked discipline, or none for a manager, is fine; a contractor keeps their own note", () => {
    expect(teamRowProblem({ user: colleague, projectRole: "ENGINEER", disciplineId: "d-mech" }, ["d-mech"])).toBeNull();
    expect(teamRowProblem({ user: colleague, projectRole: "PROJECT_MANAGER", disciplineId: "" }, ["d-mech"])).toBeNull();
    expect(teamRowProblem({ user: colleague, projectRole: "ENGINEER", disciplineId: "" }, ["d-mech"])).toBe(
      "Choose a discipline for this engineer.",
    );
    expect(
      teamRowProblem({ user: { ...colleague, role: "EXTERNAL" }, projectRole: "EXTERNAL", disciplineId: "d-gone" }, []),
    ).toBeNull();
  });
});

describe("New project's people step, when the creator is the only person", () => {
  function NewProjectPage() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          + New project
        </button>
        <NewProjectDialog open={open} onClose={() => setOpen(false)} me={ME as unknown as MeDTO} />
      </>
    );
  }

  async function goToPeopleStep() {
    render(<NewProjectPage />, { wrapper: Providers });
    await user.click(screen.getByRole("button", { name: "+ New project" }));
    await user.click(screen.getByLabelText("Name"));
    await user.keyboard("Pipeline");
    await user.click(screen.getByLabelText(/Code/));
    await user.keyboard("PL-1");
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText(/Deadline/), { target: { value: "2027-06-30" } });
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByLabelText(/Mechanical/));
    await user.click(screen.getByRole("button", { name: "Next" }));
  }

  const SOLO_NOTE =
    "You can create this project on your own. Main tasks need at least one person in a discipline — add them now with + Add person or later in the Team tab, or pick a discipline for yourself if you will do the work too.";

  it("shows a grey note, not an error, and Create project stays enabled", async () => {
    await goToPeopleStep();
    const note = screen.getByText(SOLO_NOTE);
    expect(note.className).toContain("--brand-text");
    expect(note.getAttribute("role")).toBeNull();
    expect((screen.getByRole("button", { name: "Create project" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("lets the project manager pick a discipline for themselves; the note goes and it is sent", async () => {
    actions.createProject.mockResolvedValue({ ok: true, data: { id: "pr-9" } });
    await goToPeopleStep();
    const discipline = screen.getByLabelText("Discipline") as HTMLSelectElement;
    expect(discipline.disabled).toBe(false);
    await user.selectOptions(discipline, "d-mech");
    expect(screen.queryByText(SOLO_NOTE)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect(actions.createProject).toHaveBeenCalledTimes(1);
    expect(actions.createProject.mock.calls[0][0].members).toEqual([
      { userId: "u-1", projectRole: "PROJECT_MANAGER", disciplineId: "d-mech" },
    ]);
  });

  it("unticking and ticking a discipline again on step 2 keeps everyone's pick", async () => {
    actions.createProject.mockResolvedValue({ ok: true, data: { id: "pr-9" } });
    await goToPeopleStep();
    await user.selectOptions(screen.getByLabelText("Discipline"), "d-mech");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByLabelText(/Mechanical/)); // unticked
    await user.click(screen.getByLabelText(/Mechanical/)); // ticked again before leaving step 2
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect((screen.getByLabelText("Discipline") as HTMLSelectElement).value).toBe("d-mech");
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect(actions.createProject.mock.calls[0][0].members).toEqual([
      { userId: "u-1", projectRole: "PROJECT_MANAGER", disciplineId: "d-mech" },
    ]);
  });

  it("leaving step 2 with a discipline unticked clears it from people's rows, so it is never sent hidden", async () => {
    actions.createProject.mockResolvedValue({ ok: true, data: { id: "pr-9" } });
    await goToPeopleStep();
    await user.selectOptions(screen.getByLabelText("Discipline"), "d-mech");
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByLabelText(/Mechanical/)); // unticked …
    await user.click(screen.getByRole("button", { name: "Back" })); // … and step 2 left that way
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByLabelText(/Mechanical/)); // ticked again later
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect((screen.getByLabelText("Discipline") as HTMLSelectElement).value).toBe("");
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect(actions.createProject.mock.calls[0][0].members).toEqual([
      { userId: "u-1", projectRole: "PROJECT_MANAGER", disciplineId: null },
    ]);
  });

  it("a project manager with no discipline still creates the project exactly as before", async () => {
    actions.createProject.mockResolvedValue({ ok: true, data: { id: "pr-9" } });
    await goToPeopleStep();
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect(actions.createProject.mock.calls[0][0].members).toEqual([
      { userId: "u-1", projectRole: "PROJECT_MANAGER", disciplineId: null },
    ]);
  });
});

describe("Escape closes 'Add a member' in one press unless a suggestion list is open", () => {
  it("opens with the cursor in the search and no list showing; one Escape closes the dialog", async () => {
    render(<ProjectTeamTab project={state.project as ProjectDTO} canManage />, { wrapper: Providers });
    const opener = screen.getByRole("button", { name: "+ Add member" });
    await user.click(opener);
    const search = screen.getByLabelText("Person");
    expect(document.activeElement).toBe(search);
    expect(screen.queryByText("No one matches that search.")).toBeNull(); // no list open
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("with a list open, the first Escape closes just the list and the next closes the dialog", async () => {
    render(<ProjectTeamTab project={state.project as ProjectDTO} canManage />, { wrapper: Providers });
    await user.click(screen.getByRole("button", { name: "+ Add member" }));
    await user.keyboard("Sal");
    expect(screen.getByText("No one matches that search.")).toBeTruthy(); // the list is open
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Add a member" })).toBeTruthy();
    expect(screen.queryByText("No one matches that search.")).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a click or the down arrow still shows the list", async () => {
    render(<ProjectTeamTab project={state.project as ProjectDTO} canManage />, { wrapper: Providers });
    await user.click(screen.getByRole("button", { name: "+ Add member" }));
    await user.keyboard("{ArrowDown}");
    expect(screen.getByText("No one matches that search.")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByText("No one matches that search.")).toBeNull();
    await user.click(screen.getByLabelText("Person"));
    expect(screen.getByText("No one matches that search.")).toBeTruthy();
  });
});

describe("The Team tab lets a project manager hold a discipline", () => {
  it("their Discipline box in the Members list is not greyed out, and a pick is saved", async () => {
    actions.upsertMember.mockResolvedValue({ ok: true, data: null });
    render(<ProjectTeamTab project={state.project as ProjectDTO} canManage />, { wrapper: Providers });
    const box = screen.getByLabelText("Discipline for Aisha Al Balushi") as HTMLSelectElement;
    expect(box.disabled).toBe(false);
    await user.selectOptions(box, "d-mech");
    expect(actions.upsertMember).toHaveBeenCalledWith({
      projectId: "pr-1",
      userId: "u-1",
      projectRole: "PROJECT_MANAGER",
      disciplineId: "d-mech",
    });
  });
});
