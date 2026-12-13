// New main task — one continuous form: details, the disciplines involved, and what each of them
// must deliver. Creating it also creates every discipline task in one pass.

"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { createMainTask } from "@/components/actions";
import { fieldError, useAction } from "@/components/hooks/use-action";
import { usePhases } from "@/components/hooks/use-api";
import { toDateInputValue } from "@/components/format";
import { defaultPhaseForNewWork } from "@/lib/phase-lock";
import {
  Button,
  DateInput,
  DisciplineDot,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  type FocusAfterClose,
} from "@/components/ui";
import {
  disciplineTaskTitleFor,
  mainTaskTitleTooLongFor,
  type PriorityName,
  type ProjectDTO,
} from "@/lib/zod-schemas";

/** Said under Title when the server refuses a discipline task's combined title the screen let through. */
const COMBINED_TITLE_REFUSED =
  "With a discipline name added in front, this title is too long. Shorten the title to continue.";
const COMBINED_TITLE_KEY = /^disciplineTasks\.\d+\.title$/;

type RequiredDocRow = { key: string; name: string; isMandatory: boolean };
type DisciplineRow = {
  assigneeId: string;
  deadline: string;
  isMandatory: boolean;
  documents: RequiredDocRow[];
};

const PRIORITIES: { value: PriorityName; label: string }[] = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
  { value: "CRITICAL", label: "Critical" },
];

function newKey(): string {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function NewMainTaskDialog({
  open,
  onClose,
  project,
  onOpenTeam,
}: {
  open: boolean;
  onClose: () => void;
  project: ProjectDTO;
  /** Switches the project page to its Team tab. Without it the note has no button. */
  onOpenTeam?: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { run, pending, error, fieldErrors, reset: resetAction, clearFieldError, clearError } = useAction();
  const phases = usePhases(project.id);

  // New work lands where the team is actually working — NOT simply in the first unlocked phase,
  // which is always phase one and would drag every new task back to the start of the project once
  // that phase was finished. The rule lives in src/lib/phase-lock.ts.
  const defaultPhaseId = defaultPhaseForNewWork(phases.data ?? []);

  const [phaseId, setPhaseId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<PriorityName>("MEDIUM");
  const [startDate, setStartDate] = useState("");
  const [deadline, setDeadline] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [rows, setRows] = useState<Record<string, DisciplineRow>>({});
  // The server refused a discipline task's title (the discipline name plus this title). The screen
  // checks the same rule first, so this is only a backstop if screen and server ever disagree. It is
  // said under Title in plain words and greys "Create main task" until the title changes.
  const [combinedRefused, setCombinedRefused] = useState(false);
  // Whether that refusal was the ONLY problem (nothing but the title and discipline-task titles).
  // Only then is the general banner left out; a second problem keeps it.
  const [onlyTitleRefused, setOnlyTitleRefused] = useState(false);

  const dateOrderError =
    startDate && deadline && deadline < startDate
      ? "Deadline can't be before the start date."
      : undefined;

  // "" means "not chosen yet", so the default follows the phases as soon as they arrive; the
  // explicit "No phase" option is a separate value, and a task in no phase is never gated.
  const selectedPhase = phaseId || defaultPhaseId || "";

  const selected = Object.entries(rows);
  const everyoneAssigned = selected.every(([, row]) => row.assigneeId.length > 0);
  // Each discipline task is titled "<Discipline> — <title>" and must fit the same 200-character cap
  // as any short text, so a title that fits on its own can still be too long once a ticked
  // discipline's name is put in front. Checked here, as the person types; nothing is cut off.
  const tickedNames = selected.map(
    ([disciplineId]) =>
      project.disciplines.find((item) => item.disciplineId === disciplineId)?.name ?? "Discipline",
  );
  const combinedTooLong = mainTaskTitleTooLongFor(title, tickedNames);
  const canSubmit =
    Boolean(title.trim()) &&
    Boolean(deadline) &&
    !dateOrderError &&
    selected.length > 0 &&
    everyoneAssigned &&
    !combinedTooLong &&
    !combinedRefused;

  function membersFor(disciplineId: string) {
    return project.members.filter((member) => member.disciplineId === disciplineId);
  }

  // Only a discipline with somebody in it can be ticked, so with nobody in any discipline this
  // dialog is a dead end. It says so the moment it opens, before anything is typed.
  const nobodyInADiscipline = project.disciplines.every(
    (discipline) => membersFor(discipline.disciplineId).length === 0,
  );

  // Why a greyed-out "Create main task" is greyed out, always said beside it and tied to it for a
  // screen reader — the pattern New project's Next and Create project use.
  const reasonId = useId();
  const reasons = [
    title.trim() ? null : "Add a title to continue.",
    combinedTooLong || combinedRefused ? "Shorten the title to continue." : null,
    deadline ? null : "Set a deadline to create this task — every main task needs one.",
    dateOrderError ? "Move the deadline to the start date or later to continue." : null,
    selected.length > 0 ? null : "Tick at least one discipline to continue.",
    selected.length > 0 && !everyoneAssigned
      ? "Add an assignee for each selected discipline to continue."
      : null,
  ].filter((item): item is string => item !== null);

  // "Open the Team tab" closes the dialog, which takes its opener (the New main task button) off
  // the page with the Tasks tab, so focus goes to the Team tab itself once the dialog has gone.
  const afterClose = useRef<FocusAfterClose | null>(null);

  function toggleDiscipline(disciplineId: string) {
    // A refusal about the combined title may no longer apply once the ticked disciplines change
    // (a different longest name): its line and the button's grey state go, as when the title changes.
    if (combinedRefused) {
      if (onlyTitleRefused) clearError();
      setCombinedRefused(false);
      setOnlyTitleRefused(false);
    }
    setRows((current) => {
      if (current[disciplineId]) {
        const next = { ...current };
        delete next[disciplineId];
        return next;
      }
      return {
        ...current,
        [disciplineId]: {
          assigneeId: "",
          deadline: deadline,
          isMandatory: true,
          documents: [],
        },
      };
    });
  }

  function patchRow(disciplineId: string, patch: Partial<DisciplineRow>) {
    setRows((current) => ({ ...current, [disciplineId]: { ...current[disciplineId], ...patch } }));
  }

  function reset() {
    setPhaseId("");
    setTitle("");
    setDescription("");
    setPriority("MEDIUM");
    setStartDate("");
    setDeadline("");
    setOwnerId("");
    setRows({});
    setCombinedRefused(false);
    setOnlyTitleRefused(false);
  }

  function submit() {
    const disciplineTasks = selected.map(([disciplineId, row]) => {
      const discipline = project.disciplines.find((item) => item.disciplineId === disciplineId);
      return {
        disciplineId,
        title: disciplineTaskTitleFor(discipline?.name ?? "Discipline", title),
        description: "",
        assigneeId: row.assigneeId || null,
        deadline: new Date(row.deadline || deadline),
        isMandatory: row.isMandatory,
        requiredDocuments: row.documents
          .filter((document) => document.name.trim().length > 0)
          .map((document) => ({ name: document.name.trim(), isMandatory: document.isMandatory })),
      };
    });

    run(
      () =>
        createMainTask({
          projectId: project.id,
          phaseId: selectedPhase === "NONE" || !selectedPhase ? null : selectedPhase,
          title: title.trim(),
          description: description.trim(),
          priority,
          startDate: startDate ? new Date(startDate) : null,
          deadline: new Date(deadline),
          ownerId: ownerId || null,
          disciplineTasks,
        }),
      {
        success: `Main task '${title.trim()}' created with ${disciplineTasks.length} discipline task${
          disciplineTasks.length === 1 ? "" : "s"
        }.`,
        failure: "Couldn't create this task. Try again.",
        onRefused: (refused) => {
          const named = Object.entries(refused)
            .filter(([, messages]) => messages.length > 0)
            .map(([key]) => key);
          const combined = named.some((key) => COMBINED_TITLE_KEY.test(key));
          setCombinedRefused(combined);
          setOnlyTitleRefused(
            combined && named.every((key) => key === "title" || COMBINED_TITLE_KEY.test(key)),
          );
        },
        onSuccess: (task) => {
          void queryClient.invalidateQueries({ queryKey: ["project", project.id] });
          void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
          reset();
          onClose();
          router.push(`/tasks/${task.id}`);
        },
      },
    );
  }

  // Closing without creating forgets the half-filled form, and any refusal it was showing, so the
  // next "New main task" starts clean rather than with somebody's abandoned text.
  function cancel() {
    reset();
    resetAction();
    onClose();
  }

  // Anything typed is cleared exactly as Cancel clears it, then the page switches to Team.
  function openTeamTab() {
    afterClose.current = () =>
      document.querySelector<HTMLElement>('[role="tab"][data-tab-id="team"]');
    cancel();
    onOpenTeam?.();
  }

  return (
    <Modal
      open={open}
      onClose={cancel}
      size="lg"
      title={`New main task — ${project.name}`}
      focusAfterCloseRef={afterClose}
      footer={
        <div className="flex flex-col items-end gap-1">
          <Button
            onClick={submit}
            loading={pending}
            disabled={!canSubmit}
            aria-describedby={!canSubmit && reasons.length > 0 ? reasonId : undefined}
          >
            {pending ? "Creating…" : "Create main task"}
          </Button>
          {reasons.length > 0 ? (
            <span id={reasonId} className="flex flex-col items-end gap-1 text-right text-xs text-[var(--brand-gray)]">
              {reasons.map((reason) => (
                <span key={reason}>{reason}</span>
              ))}
            </span>
          ) : null}
        </div>
      }
    >
      <div className="space-y-5">
        {/* A refusal about the combined title is said under Title instead of this generic line. */}
        {error && !onlyTitleRefused ? <ErrorBanner message="Couldn't create this task. Try again." /> : null}

        {nobodyInADiscipline ? (
          <div className="space-y-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--page-bg)] p-3">
            <p className="text-sm text-[var(--brand-ink)]">
              Nobody is in a discipline on this project yet, so a main task can&apos;t be created.
              Add people in the Team tab first.
            </p>
            {onOpenTeam ? (
              <Button variant="secondary" onClick={openTeamTab}>
                Open the Team tab
              </Button>
            ) : null}
          </div>
        ) : null}

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-gray)]">
            Details
          </h3>
          <Field
            label="Title"
            error={
              fieldError(fieldErrors, "title") ??
              combinedTooLong?.message ??
              (combinedRefused ? COMBINED_TITLE_REFUSED : undefined)
            }
            // The visible line counts the length; a screen reader hears a steady sentence once.
            errorAnnouncement={
              !fieldError(fieldErrors, "title") && combinedTooLong ? combinedTooLong.announcement : undefined
            }
          >
            <Input
              value={title}
              onChange={(event) => {
                clearFieldError("title");
                // A refusal that was only about the title no longer applies once it changes: its
                // line and the button's grey state go. Any other problem keeps its banner.
                if (combinedRefused && onlyTitleRefused) clearError();
                setCombinedRefused(false);
                setOnlyTitleRefused(false);
                setTitle(event.target.value);
              }}
              required />
          </Field>
          <Field label="Description">
            <Textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Priority">
              <Select
                value={priority}
                onChange={(event) => setPriority(event.target.value as PriorityName)}
              >
                {PRIORITIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Start date">
              <DateInput value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </Field>
            <Field
              label="Deadline"
              hint="Required"
              error={dateOrderError ?? fieldError(fieldErrors, "deadline")}
            >
              <DateInput
                value={deadline}
                min={startDate || undefined}
                onChange={(event) => {
                  clearFieldError("deadline");
                  const value = event.target.value;
                  setDeadline(value);
                  setRows((current) => {
                    const next: Record<string, DisciplineRow> = {};
                    for (const [id, row] of Object.entries(current)) {
                      next[id] = { ...row, deadline: row.deadline || value };
                    }
                    return next;
                  });
                }}
              />
            </Field>
          </div>
          {(phases.data ?? []).length > 0 ? (
            <Field
              label="Phase"
              hint="A phase stays locked until the phase before it is complete. Work can be planned into a locked phase; it just can't be completed there yet."
            >
              <Select
                value={selectedPhase}
                onChange={(event) => setPhaseId(event.target.value)}
              >
                {(phases.data ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.locked ? " (locked)" : ""}
                  </option>
                ))}
                <option value="NONE">No phase</option>
              </Select>
            </Field>
          ) : null}
          <Field label="Owner">
            <Select value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
              <option value="">No owner yet</option>
              {/* Never a contractor: they only see their own discipline tasks, so a main task they
                  owned would be "not found" for them. The server refuses it too. */}
              {project.members
                .filter((member) => member.projectRole !== "EXTERNAL")
                .map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.userName}
                  </option>
                ))}
            </Select>
          </Field>
        </section>

        <section className="space-y-3 border-t border-[var(--border)] pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-gray)]">
            Disciplines involved
          </h3>
          {project.disciplines.length === 0 ? (
            <p className="text-sm text-[var(--brand-text)]">
              No disciplines on this project yet — add them in the Team tab first.
            </p>
          ) : null}
          {project.disciplines.map((discipline) => {
            const members = membersFor(discipline.disciplineId);
            const row = rows[discipline.disciplineId];
            return (
              <div key={discipline.id} className="rounded-[var(--radius)] border border-[var(--border)] p-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(row)}
                    disabled={members.length === 0}
                    onChange={() => toggleDiscipline(discipline.disciplineId)}
                  />
                  <DisciplineDot colorHex={discipline.colorHex} code={discipline.code} />
                  <span className="min-w-0 break-words [overflow-wrap:anywhere] font-semibold text-[var(--brand-ink)]">
                    {discipline.name}
                  </span>
                </label>
                {members.length === 0 ? (
                  <p className="mt-1 break-words [overflow-wrap:anywhere] text-xs text-[var(--brand-gray)]">
                    No one&apos;s assigned to {discipline.name} on this project yet — add them in the
                    Team tab first.
                  </p>
                ) : null}

                {row ? (
                  <div className="mt-3 space-y-3 border-l-2 border-[var(--brand-accent)] pl-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Assignee">
                        <Select
                          value={row.assigneeId}
                          onChange={(event) =>
                            patchRow(discipline.disciplineId, { assigneeId: event.target.value })
                          }
                        >
                          <option value="">Choose someone…</option>
                          {members.map((member) => (
                            <option key={member.userId} value={member.userId}>
                              {member.userName}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field
                        label="Deadline"
                        error={
                          row.deadline && deadline && row.deadline > deadline
                            ? "Discipline task deadline can't be after the main task's deadline."
                            : undefined
                        }
                      >
                        <DateInput
                          value={row.deadline}
                          max={deadline || undefined}
                          onChange={(event) =>
                            patchRow(discipline.disciplineId, { deadline: event.target.value })
                          }
                        />
                      </Field>
                    </div>

                    <label className="flex items-center gap-2 text-sm text-[var(--brand-text)]">
                      <input
                        type="checkbox"
                        checked={row.isMandatory}
                        onChange={(event) =>
                          patchRow(discipline.disciplineId, { isMandatory: event.target.checked })
                        }
                      />
                      This discipline must finish before the main task can be complete
                    </label>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-gray)]">
                        Required documents
                      </p>
                      {row.documents.length === 0 ? (
                        <p className="text-xs text-[var(--brand-gray)]">
                          No required documents — this discipline task can be marked complete
                          without an upload.
                        </p>
                      ) : null}
                      {row.documents.map((document) => (
                        <div key={document.key} className="flex flex-wrap items-center gap-2">
                          <Input
                            aria-label="Required document name"
                            value={document.name}
                            placeholder="e.g. Isometric drawing"
                            className="w-56"
                            onChange={(event) =>
                              patchRow(discipline.disciplineId, {
                                documents: row.documents.map((item) =>
                                  item.key === document.key
                                    ? { ...item, name: event.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                          <label className="flex items-center gap-1 text-xs text-[var(--brand-text)]">
                            <input
                              type="checkbox"
                              checked={document.isMandatory}
                              onChange={(event) =>
                                patchRow(discipline.disciplineId, {
                                  documents: row.documents.map((item) =>
                                    item.key === document.key
                                      ? { ...item, isMandatory: event.target.checked }
                                      : item,
                                  ),
                                })
                              }
                            />
                            Mandatory
                          </label>
                          <Button
                            variant="ghost"
                            aria-label={`Remove ${document.name || "document"}`}
                            onClick={() =>
                              patchRow(discipline.disciplineId, {
                                documents: row.documents.filter(
                                  (item) => item.key !== document.key,
                                ),
                              })
                            }
                          >
                            ×
                          </Button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          patchRow(discipline.disciplineId, {
                            documents: [
                              ...row.documents,
                              { key: newKey(), name: "", isMandatory: true },
                            ],
                          })
                        }
                        className="text-sm font-semibold text-[var(--brand-primary)] underline underline-offset-2"
                      >
                        + Add required document
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>

        {/* Repeats the typed title, which may be one long unbroken word: it wraps anywhere. */}
        <p className="break-words [overflow-wrap:anywhere] text-xs text-[var(--brand-gray)]">
          Discipline task titles default to &quot;{`<Discipline> — ${title || "main task title"}`}
          &quot; and their deadlines to {deadline ? toDateInputValue(new Date(deadline)) : "the main task's deadline"}.
        </p>
      </div>
    </Modal>
  );
}
