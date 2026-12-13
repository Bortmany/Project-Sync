// Main-task detail: the derived status and progress up top, the discipline cards in the middle,
// and the role-gated actions in the right rail.

"use client";

import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  clearOverride,
  createDisciplineTask,
  overrideMainTaskStatus,
  setMainTaskPhase,
  updateMainTask,
} from "@/components/actions";
import { MainTaskActivity } from "@/components/activity/activity-feeds";
import { MainTaskComments } from "@/components/comments/comment-list";
import { MainTaskDocumentsTab } from "@/components/documents/main-task-documents";
import { MainTaskTimelineTab } from "@/components/gantt/timeline-tab";
import { fieldError, useAction } from "@/components/hooks/use-action";
import {
  isManagerOn,
  useMainTask,
  useMe,
  usePhases,
  useProject,
} from "@/components/hooks/use-api";
import { FavoriteStar } from "@/components/shell/favorite-star";
import { formatDate, formatDateRange, toDateInputValue } from "@/components/format";
import { ChevronRightIcon } from "@/components/shell/icons";
import {
  Avatar,
  Breadcrumb,
  Button,
  Card,
  CompanyBadge,
  DateInput,
  DisciplineDot,
  EmptyState,
  ErrorBanner,
  Field,
  Input,
  Modal,
  PriorityFlag,
  ProgressBar,
  Select,
  Skeleton,
  SkeletonRows,
  StatusBadge,
  Tabs,
  Textarea,
} from "@/components/ui";
import {
  DISCIPLINE_TASK_TITLE_TOO_LONG_ANNOUNCEMENT,
  SHORT_TEXT_MAX,
  disciplineTaskTitleTooLong,
  type MainTaskDTO,
  type PriorityName,
  type ProjectDTO,
  type TaskStatusName,
} from "@/lib/zod-schemas";

const PRIORITIES: { value: PriorityName; label: string }[] = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
  { value: "CRITICAL", label: "Critical" },
];

export function EditDetailsDialog({
  task,
  project,
  open,
  onClose,
}: {
  task: MainTaskDTO;
  project: ProjectDTO | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { run, pending, error, fieldErrors, reset, clearFieldError } = useAction();
  const phases = usePhases(task.projectId);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [priority, setPriority] = useState<PriorityName>(task.priority);
  const [startDate, setStartDate] = useState(toDateInputValue(task.startDate));
  const [deadline, setDeadline] = useState(toDateInputValue(task.deadline));
  const [ownerId, setOwnerId] = useState(task.ownerId ?? "");
  const [phaseId, setPhaseId] = useState(task.phaseId ?? "NONE");

  // A cancelled edit forgets what was typed: opening the dialog again shows the saved task.
  function cancel() {
    reset();
    setTitle(task.title);
    setDescription(task.description);
    setPriority(task.priority);
    setStartDate(toDateInputValue(task.startDate));
    setDeadline(toDateInputValue(task.deadline));
    setOwnerId(task.ownerId ?? "");
    setPhaseId(task.phaseId ?? "NONE");
    onClose();
  }

  const dateOrderError =
    startDate && deadline && deadline < startDate
      ? "Deadline can't be before the start date."
      : undefined;

  return (
    <Modal
      open={open}
      title="Edit task details"
      onClose={cancel}
      footer={
        <>
          <Button variant="ghost" onClick={cancel}>
            Cancel
          </Button>
          <Button
            loading={pending}
            disabled={!title.trim() || !deadline || Boolean(dateOrderError)}
            onClick={() =>
              run(
                async () => {
                  const saved = await updateMainTask({
                    id: task.id,
                    title: title.trim(),
                    description: description.trim(),
                    priority,
                    startDate: startDate ? new Date(startDate) : null,
                    deadline: new Date(deadline),
                    ownerId: ownerId || null,
                  });
                  if (!saved.ok) return saved;

                  // Moving between phases is its own recorded change (setMainTaskPhase), so it is
                  // sent separately and only when the choice actually changed. Its answer is the
                  // one that decides how this save reports: a refused move is not a saved task.
                  const next = phaseId === "NONE" ? null : phaseId;
                  if (next === (task.phaseId ?? null)) return saved;

                  const moved = await setMainTaskPhase({ id: task.id, phaseId: next });
                  if (!moved.ok) {
                    // The details did save, so the page behind the dialog is refreshed even though
                    // this save is reported as a failure.
                    void queryClient.invalidateQueries({ queryKey: ["task", task.id] });
                    return {
                      ok: false as const,
                      error: `The details were saved, but the phase could not be changed. ${moved.error}`,
                      fieldErrors: moved.fieldErrors,
                    };
                  }
                  return moved;
                },
                {
                  success: "Task updated.",
                  failure: "Couldn't save these changes. Try again.",
                  onSuccess: () => {
                    void queryClient.invalidateQueries({ queryKey: ["task", task.id] });
                    void queryClient.invalidateQueries({ queryKey: ["project", task.projectId] });
                    void queryClient.invalidateQueries({
                      queryKey: ["project", task.projectId, "phases"],
                    });
                    onClose();
                  },
                },
              )
            }
          >
            Save changes
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message="Couldn't save these changes. Try again." /> : null}
        <Field label="Title" error={fieldError(fieldErrors, "title")}>
          <Input
            value={title}
            onChange={(event) => {
              clearFieldError("title");
              setTitle(event.target.value);
            }}
          />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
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
          <Field label="Deadline" error={dateOrderError}>
            <DateInput
              value={deadline}
              min={startDate || undefined}
              onChange={(event) => setDeadline(event.target.value)}
            />
          </Field>
        </div>
        {(phases.data ?? []).length > 0 ? (
          <Field
            label="Phase"
            hint="Work can be moved into a locked phase at any time. It just can't be completed there until the gate opens."
          >
            <Select value={phaseId} onChange={(event) => setPhaseId(event.target.value)}>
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
            <option value="">No owner</option>
            {/* Never a contractor (the server refuses it). One set before that rule stays listed so
                the box still says who it is until somebody changes it. */}
            {(project?.members ?? [])
              .filter((member) => member.projectRole !== "EXTERNAL" || member.userId === task.ownerId)
              .map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.userName}
                </option>
              ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

export function OverrideDialog({
  task,
  open,
  onClose,
}: {
  task: MainTaskDTO;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { run, pending, error, fieldErrors, reset, clearFieldError } = useAction();
  const [status, setStatus] = useState<TaskStatusName>("COMPLETED");
  const [reason, setReason] = useState("");

  // A cancelled override forgets what was typed: opening it again starts blank.
  function cancel() {
    reset();
    setStatus("COMPLETED");
    setReason("");
    onClose();
  }

  const remaining = task.counts.disciplineTasks - task.counts.completed;

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["task", task.id] });
    void queryClient.invalidateQueries({ queryKey: ["project", task.projectId] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }

  return (
    <Modal
      open={open}
      title="Override task status"
      onClose={cancel}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={cancel}>
            Cancel
          </Button>
          <Button
            loading={pending}
            onClick={() =>
              run(() => overrideMainTaskStatus({ id: task.id, status, reason: reason.trim() }), {
                success: `Status overridden to ${status === "COMPLETED" ? "Completed" : status === "BLOCKED" ? "Blocked" : "In progress"}.`,
                failure: "Couldn't apply the override. Try again.",
                onSuccess: () => {
                  refresh();
                  cancel();
                },
              })
            }
          >
            Apply override
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message={error} /> : null}
        <p>
          This task follows its discipline tasks: {remaining} of {task.counts.disciplineTasks} are
          still open. Overriding forces the status and records your reason in the audit trail.
        </p>
        <Field label="New status">
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value as TaskStatusName)}
          >
            <option value="COMPLETED">Completed</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="BLOCKED">Blocked</option>
          </Select>
        </Field>
        <Field label="Reason" error={fieldError(fieldErrors, "reason")}>
          <Textarea
            value={reason}
            placeholder="Why are you overriding the normal completion rules?"
            onChange={(event) => {
              clearFieldError("reason");
              setReason(event.target.value);
            }}
          />
        </Field>
        {task.statusOverride ? (
          <Button
            variant="secondary"
            loading={pending}
            onClick={() =>
              run(() => clearOverride({ id: task.id }), {
                success: "Override cleared.",
                failure: "Couldn't clear the override. Try again.",
                onSuccess: () => {
                  refresh();
                  cancel();
                },
              })
            }
          >
            Clear override
          </Button>
        ) : null}
      </div>
    </Modal>
  );
}

export function AddDisciplineTaskDialog({
  task,
  project,
  open,
  onClose,
}: {
  task: MainTaskDTO;
  project: ProjectDTO | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { run, pending, error, fieldErrors, reset, clearFieldError } = useAction();
  const [disciplineId, setDisciplineId] = useState("");
  const [title, setTitle] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [deadline, setDeadline] = useState(toDateInputValue(task.deadline));
  const [isMandatory, setIsMandatory] = useState(true);

  // A cancelled add forgets what was typed: opening it again starts from a blank task.
  function cancel() {
    reset();
    setDisciplineId("");
    setTitle("");
    setAssigneeId("");
    setDeadline(toDateInputValue(task.deadline));
    setIsMandatory(true);
    onClose();
  }

  const members = (project?.members ?? []).filter(
    (member) => member.disciplineId === disciplineId,
  );
  // The title is pre-filled "<Discipline> — <main task title>", which can pass the server's limit
  // (src/lib/zod-schemas.ts). Said as soon as it does, not after Add; nothing is cut off.
  const titleTooLong = disciplineTaskTitleTooLong(title);

  return (
    <Modal
      open={open}
      title="Add a discipline task"
      onClose={cancel}
      footer={
        <div className="flex items-start gap-2">
          <Button variant="ghost" onClick={cancel}>
            Cancel
          </Button>
          <div className="flex flex-col items-end gap-1">
            <Button
              loading={pending}
              disabled={!disciplineId || !title.trim() || !deadline || titleTooLong !== null}
              aria-describedby={titleTooLong ? "add-discipline-task-reason" : undefined}
              onClick={() =>
                run(
                  () =>
                    createDisciplineTask({
                      mainTaskId: task.id,
                      disciplineId,
                      title: title.trim(),
                      assigneeId: assigneeId || null,
                      deadline: new Date(deadline),
                      priority: task.priority,
                      isMandatory,
                      requiredDocuments: [],
                    }),
                  {
                    success: "Discipline task added.",
                    failure: "Couldn't add this discipline task. Try again.",
                    onSuccess: () => {
                      void queryClient.invalidateQueries({ queryKey: ["task", task.id] });
                      void queryClient.invalidateQueries({ queryKey: ["project", task.projectId] });
                      cancel();
                    },
                  },
                )
              }
            >
              Add task
            </Button>
            {/* What a greyed-out Add is waiting for, tied to it — as New project's Next does. */}
            {titleTooLong ? (
              <span id="add-discipline-task-reason" className="text-right text-xs text-[var(--brand-gray)]">
                Shorten the title to continue.
              </span>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message="Couldn't add this discipline task. Try again." /> : null}
        <Field label="Discipline">
          <Select
            value={disciplineId}
            onChange={(event) => {
              setDisciplineId(event.target.value);
              const discipline = project?.disciplines.find(
                (item) => item.disciplineId === event.target.value,
              );
              setTitle(discipline ? `${discipline.name} — ${task.title}` : task.title);
            }}
          >
            <option value="">Choose a discipline…</option>
            {(project?.disciplines ?? []).map((discipline) => (
              <option key={discipline.id} value={discipline.disciplineId}>
                {discipline.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Title"
          counter={{ text: `${title.trim().length} / ${SHORT_TEXT_MAX}`, over: titleTooLong !== null }}
          error={fieldError(fieldErrors, "title") ?? titleTooLong ?? undefined}
          // The visible line counts the length; a screen reader hears a steady sentence once.
          errorAnnouncement={
            !fieldError(fieldErrors, "title") && titleTooLong
              ? DISCIPLINE_TASK_TITLE_TOO_LONG_ANNOUNCEMENT
              : undefined
          }
        >
          <Input
            value={title}
            onChange={(event) => {
              clearFieldError("title");
              setTitle(event.target.value);
            }}
          />
        </Field>
        <Field label="Assignee">
          <Select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}>
            <option value="">No one yet</option>
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.userName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Deadline" hint="Required">
          <DateInput value={deadline} onChange={(event) => setDeadline(event.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isMandatory}
            onChange={(event) => setIsMandatory(event.target.checked)}
          />
          This discipline must finish before the main task can be complete
        </label>
      </div>
    </Modal>
  );
}

export function MainTaskView({ taskId }: { taskId: string }) {
  const me = useMe();
  const task = useMainTask(taskId);
  const project = useProject(task.data?.projectId ?? "");
  const [editOpen, setEditOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  if (task.isError) {
    return (
      <ErrorBanner
        message="Couldn't load this task. Try refreshing the page."
        onRetry={() => void task.refetch()}
      />
    );
  }

  if (task.isPending || !task.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-3 w-56 max-w-full" />
        <Skeleton className="h-7 w-96 max-w-full" />
        <SkeletonRows rows={5} />
      </div>
    );
  }

  const data = task.data;
  // Managing follows this project's team list, not the org-wide role — a project manager elsewhere
  // is an ordinary member here. The server enforces the same rule.
  const canManage = isManagerOn(me.data, project.data);
  // Contractors are left out: a mention on a main task never reaches one (notifiableRecipients() in
  // comments.ts), so offering them would promise a message that is never sent.
  const mentionable = (project.data?.members ?? [])
    .filter((member) => member.projectRole !== "EXTERNAL")
    .map((member) => ({
      userId: member.userId,
      userName: member.userName,
    }));
  // The departments on this project, for "@Mechanical". Already loaded with the project — no
  // second fetch for the composer.
  const mentionableDepartments = (project.data?.disciplines ?? []).map((discipline) => ({
    id: discipline.disciplineId,
    name: discipline.name,
    colorHex: discipline.colorHex,
  }));

  return (
    <div className="space-y-5">
      <Breadcrumb
        items={[
          { label: "Projects", href: "/projects" },
          { label: project.data?.name ?? data.projectCode, href: `/projects/${data.projectId}` },
          { label: data.title },
        ]}
      />

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words [overflow-wrap:anywhere] text-xl font-semibold text-[var(--brand-primary)]">
            {data.title}
          </h1>
          <StatusBadge status={data.effectiveStatus} overridden={Boolean(data.statusOverride)} />
          {data.statusOverride ? (
            <span
              className="rounded-full bg-[var(--brand-stone)] px-2 py-0.5 text-xs font-semibold text-[var(--brand-ink)]"
              title={`Overridden by ${data.overriddenByName ?? "someone"} — reason: ${
                data.overrideReason ?? "not recorded"
              }`}
            >
              Overridden
            </span>
          ) : null}
          <PriorityFlag priority={data.priority} />
          <FavoriteStar targetType="MAIN_TASK" targetId={data.id} />
        </div>

        <div className="max-w-md space-y-1">
          <p className="text-sm text-[var(--brand-text)]">
            {data.counts.completed} of {data.counts.disciplineTasks} disciplines complete ·{" "}
            {data.progressPct}%
          </p>
          <ProgressBar pct={data.progressPct} />
        </div>

        <p
          className="text-sm"
          style={{ color: data.isOverdue ? "var(--status-blocked)" : "var(--brand-text)" }}
        >
          Deadline {formatDate(data.deadline)}
          {data.isOverdue ? " — overdue" : ""}
        </p>
      </header>

      {/*
        The action bar. Everything someone running this task can do sits directly under the header,
        the same way the discipline-task page works, instead of hiding in the right rail below the
        fold. The dialogs themselves stay mounted further down.
      */}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-white p-3">
          <Button variant="secondary" onClick={() => setEditOpen(true)}>
            Edit details
          </Button>
          <Button variant="secondary" onClick={() => setOverrideOpen(true)}>
            Override status
          </Button>
          <Button className="sm:ml-auto" onClick={() => setAddOpen(true)}>
            Add discipline task
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-5">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--brand-ink)]">Discipline progress</h2>

            {data.disciplineSummary.length === 0 ? (
              <EmptyState
                message="No discipline tasks yet. Add one to get the work moving."
                action={
                  canManage ? (
                    <Button onClick={() => setAddOpen(true)}>+ Add discipline task</Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="space-y-2">
                {data.disciplineSummary.map((item) => (
                  <li key={item.disciplineTaskId}>
                    <Link
                      href={`/discipline-tasks/${item.disciplineTaskId}`}
                      className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius)] border border-[var(--border)] bg-white p-3 transition-colors hover:border-[var(--brand-primary)] hover:bg-[var(--page-bg)] ${
                        item.status === "BLOCKED" ? "border-l-4 border-l-[var(--status-blocked)]" : ""
                      }`}
                    >
                      <DisciplineDot colorHex={item.colorHex} code={item.code} showCode />
                      <span className="w-full min-w-0 basis-full break-words [overflow-wrap:anywhere] text-sm font-semibold text-[var(--brand-ink)] sm:w-auto sm:flex-1 sm:basis-40">
                        {item.title}
                      </span>
                      {item.assigneeName ? (
                        <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-2 text-xs text-[var(--brand-text)]">
                          <Avatar name={item.assigneeName} size={24} />
                          <span className="truncate">{item.assigneeName}</span>
                          <CompanyBadge companyName={item.assigneeCompanyName} />
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--brand-gray)]">Unassigned</span>
                      )}
                      <span
                        className="text-xs"
                        style={{
                          color: item.isOverdue ? "var(--status-blocked)" : "var(--brand-text)",
                        }}
                      >
                        {formatDate(item.deadline)}
                      </span>
                      {item.requiredDocsTotal > 0 ? (
                        <span
                          className="text-xs"
                          style={{
                            // Red only while documents are genuinely still missing. A completed
                            // task is settled, so its count is just a fact, not a warning.
                            color:
                              item.requiredDocsSatisfied < item.requiredDocsTotal &&
                              item.status !== "COMPLETED"
                                ? "var(--status-blocked)"
                                : "var(--brand-gray)",
                          }}
                        >
                          {item.requiredDocsSatisfied}/{item.requiredDocsTotal} documents
                        </span>
                      ) : null}
                      <StatusBadge status={item.status} />
                      <ChevronRightIcon className="shrink-0 text-[var(--brand-gray)]" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Tabs
            items={[
              {
                id: "documents",
                label: "Documents",
                content: (
                  <MainTaskDocumentsTab
                    task={data}
                    canDelete={canManage}
                    me={me.data}
                    project={project.data}
                  />
                ),
              },
              {
                id: "comments",
                label: "Comments",
                content: (
                  <MainTaskComments
                    mainTaskId={data.id}
                    projectId={data.projectId}
                    members={mentionable}
                    departments={mentionableDepartments}
                  />
                ),
              },
              {
                id: "activity",
                label: "Activity",
                content: <MainTaskActivity mainTaskId={data.id} />,
              },
              {
                id: "timeline",
                label: "Timeline",
                content: <MainTaskTimelineTab taskId={data.id} projectId={data.projectId} />,
              },
            ]}
          />
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:self-start">
          <Card title="Details">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-[var(--brand-gray)]">Owner</dt>
                <dd className="mt-1 flex items-center gap-2 text-[var(--brand-ink)]">
                  {data.ownerName ? (
                    <>
                      <Avatar name={data.ownerName} size={24} />
                      {data.ownerName}
                    </>
                  ) : (
                    <span className="text-[var(--brand-gray)]">No owner</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--brand-gray)]">Phase</dt>
                <dd className="mt-1 text-[var(--brand-ink)]">
                  {data.phaseName ?? (
                    <span className="text-[var(--brand-gray)]">No phase — never gated</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--brand-gray)]">Created</dt>
                <dd className="mt-1">
                  {data.createdByName} · {formatDate(data.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--brand-gray)]">Dates</dt>
                <dd className="mt-1">
                  {formatDateRange(data.startDate, data.deadline)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--brand-gray)]">Disciplines involved</dt>
                <dd className="mt-1 space-y-1">
                  {data.disciplineSummary.map((item) => (
                    <span key={item.disciplineId} className="flex items-center gap-2">
                      <DisciplineDot colorHex={item.colorHex} code={item.code} showCode />
                      <StatusBadge status={item.status} />
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
          </Card>

        </aside>
      </div>

      {canManage ? (
        <>
          <EditDetailsDialog
            task={data}
            project={project.data}
            open={editOpen}
            onClose={() => setEditOpen(false)}
          />
          <OverrideDialog task={data} open={overrideOpen} onClose={() => setOverrideOpen(false)} />
          <AddDisciplineTaskDialog
            task={data}
            project={project.data}
            open={addOpen}
            onClose={() => setAddOpen(false)}
          />
        </>
      ) : null}
    </div>
  );
}
