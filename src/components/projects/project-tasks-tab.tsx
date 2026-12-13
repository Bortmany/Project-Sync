// A project's Tasks tab: filter chips, a sort, and the main-task table.

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PhaseRail, UNPHASED } from "@/components/projects/phase-rail";
import { NewMainTaskDialog } from "@/components/tasks/new-main-task-dialog";
import { useProjectMainTasks, type MainTaskFilters } from "@/components/hooks/use-api";
import { formatDate, isDueSoon } from "@/components/format";
import {
  Button,
  DisciplineDot,
  EmptyState,
  ErrorBanner,
  FilterChips,
  PhoneCard,
  PhoneCardList,
  DesktopTable,
  CellText,
  PriorityFlag,
  ProgressBar,
  Select,
  SkeletonRows,
  StatusBadge,
  hasActiveFilters,
  type ActiveFilters,
  type FilterDimension,
} from "@/components/ui";
import type { MainTaskListItemDTO, ProjectDTO } from "@/lib/zod-schemas";

type SortKey = "deadline" | "priority" | "status" | "title";

const PRIORITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/** Module-level so the "every task" query keeps one stable key however often the tab re-renders. */
const NO_FILTERS: MainTaskFilters = {};

function sortTasks(tasks: MainTaskListItemDTO[], sort: SortKey): MainTaskListItemDTO[] {
  const copy = [...tasks];
  if (sort === "priority") {
    copy.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9));
  } else if (sort === "status") {
    copy.sort((a, b) => a.effectiveStatus.localeCompare(b.effectiveStatus));
  } else if (sort === "title") {
    copy.sort((a, b) => a.title.localeCompare(b.title));
  } else {
    copy.sort((a, b) => a.deadline.getTime() - b.deadline.getTime());
  }
  return copy;
}

export function ProjectTasksTab({
  project,
  canManage,
  onOpenTeam,
}: {
  project: ProjectDTO;
  canManage: boolean;
  /** Switches the project page to its Team tab (New main task's "Open the Team tab"). */
  onOpenTeam?: () => void;
}) {
  const [active, setActive] = useState<ActiveFilters>({});
  const [sort, setSort] = useState<SortKey>("deadline");
  const [dialogOpen, setDialogOpen] = useState(false);
  /** A phase id, the "unphased" bucket, or null for every task on the project. */
  const [phase, setPhase] = useState<string | null>(null);

  const filters: MainTaskFilters = useMemo(
    () => ({
      status: active.status ?? [],
      disciplineId: active.disciplineId ?? [],
      priority: active.priority ?? [],
      assigneeId: active.assigneeId ?? [],
    }),
    [active],
  );

  const tasks = useProjectMainTasks(project.id, filters);
  // The phase segments show the project's real counts, straight from the phases route, so the
  // "Unphased" segment beside them has to be counted the same way — over every main task, not over
  // whatever the chips have narrowed the table to.
  const everyTask = useProjectMainTasks(project.id, NO_FILTERS);
  const unphasedCount = (everyTask.data ?? []).filter((task) => task.phaseId === null).length;

  const shown = tasks.data ?? [];
  const inPhase = phase
    ? shown.filter((task) => (phase === UNPHASED ? task.phaseId === null : task.phaseId === phase))
    : shown;
  const rows = sortTasks(inPhase, sort);

  const dimensions: FilterDimension[] = [
    {
      key: "status",
      label: "Status",
      single: true,
      options: [
        { value: "NOT_STARTED", label: "Not started" },
        { value: "IN_PROGRESS", label: "In progress" },
        { value: "BLOCKED", label: "Blocked" },
        { value: "AWAITING_REVIEW", label: "Awaiting review" },
        { value: "COMPLETED", label: "Completed" },
      ],
    },
    {
      key: "disciplineId",
      label: "Discipline",
      single: true,
      options: project.disciplines.map((discipline) => ({
        value: discipline.disciplineId,
        label: discipline.name,
        adornment: <DisciplineDot colorHex={discipline.colorHex} code={discipline.code} />,
      })),
    },
    {
      key: "priority",
      label: "Priority",
      single: true,
      options: [
        { value: "LOW", label: "Low" },
        { value: "MEDIUM", label: "Medium" },
        { value: "HIGH", label: "High" },
        { value: "CRITICAL", label: "Critical" },
      ],
    },
    {
      key: "assigneeId",
      label: "Assignee",
      single: true,
      options: project.members.map((member) => ({
        value: member.userId,
        label: member.userName,
      })),
    },
  ];

  // The empty state carries its own "+ New main task"; the toolbar one would be a second copy.
  const showEmptyState =
    !tasks.isError && !tasks.isPending && rows.length === 0 && !hasActiveFilters(active) && phase === null;

  return (
    <div className="space-y-4">
      <PhaseRail
        projectId={project.id}
        canManage={canManage}
        unphasedCount={unphasedCount}
        selected={phase}
        onSelect={setPhase}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <FilterChips filters={dimensions} active={active} onChange={setActive} />
        <div className="flex items-center gap-2">
          <label htmlFor="project-task-sort" className="text-xs text-[var(--brand-text)]">
            Sort by
          </label>
          <Select
            id="project-task-sort"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            className="w-40"
          >
            <option value="deadline">Deadline</option>
            <option value="priority">Priority</option>
            <option value="status">Status</option>
            <option value="title">Title</option>
          </Select>
          {canManage && !showEmptyState ? (
            <Button onClick={() => setDialogOpen(true)} className="whitespace-nowrap">
              + New main task
            </Button>
          ) : null}
        </div>
      </div>

      {tasks.isError ? (
        <ErrorBanner
          message="Couldn't load tasks. Try refreshing the page."
          onRetry={() => void tasks.refetch()}
        />
      ) : tasks.isPending ? (
        <SkeletonRows rows={8} />
      ) : rows.length === 0 && (hasActiveFilters(active) || phase !== null) ? (
        <div className="py-8 text-center text-sm text-[var(--brand-text)]">
          <p>No tasks match your filters.</p>
          <button
            type="button"
            onClick={() => {
              setActive({});
              setPhase(null);
            }}
            className="inline-flex min-h-11 items-center mt-1 font-semibold text-[var(--brand-primary)] underline underline-offset-2"
          >
            Clear filters
          </button>
        </div>
      ) : rows.length === 0 ? (
        canManage ? (
          <EmptyState
            message="No main tasks yet. Break this project down into tasks to get the team moving."
            action={<Button onClick={() => setDialogOpen(true)}>+ New main task</Button>}
          />
        ) : (
          <EmptyState message="No main tasks yet. Check back once your project manager sets up the work." />
        )
      ) : (
        <>
        <PhoneCardList label="Main tasks">
          {rows.map((task) => {
            const soon = !task.isOverdue && isDueSoon(task.deadline);
            return (
              <PhoneCard
                key={task.id}
                href={`/tasks/${task.id}`}
                title={task.title}
                fields={[
                  {
                    label: "Deadline",
                    value: (
                      <span
                        style={{
                          color: task.isOverdue
                            ? "var(--status-blocked)"
                            : soon
                              ? "var(--brand-stone)"
                              : "var(--brand-text)",
                        }}
                      >
                        {formatDate(task.deadline)}
                        {task.isOverdue ? " · overdue" : ""}
                      </span>
                    ),
                  },
                  {
                    label: "Status",
                    value: <StatusBadge status={task.effectiveStatus} overridden={task.hasOverride} />,
                  },
                  { label: "Priority", value: <PriorityFlag priority={task.priority} /> },
                  {
                    label: "Disciplines",
                    hidden: task.disciplineSummary.length === 0,
                    value: (
                      <span className="inline-flex flex-wrap items-center gap-1">
                        {task.disciplineSummary.slice(0, 4).map((item) => (
                          <DisciplineDot key={item.disciplineId} colorHex={item.colorHex} code={item.code} />
                        ))}
                        {task.disciplineSummary.length > 4 ? (
                          <span className="text-xs text-[var(--brand-gray)]">
                            +{task.disciplineSummary.length - 4}
                          </span>
                        ) : null}
                      </span>
                    ),
                  },
                  {
                    label: "Progress",
                    value: (
                      <ProgressBar
                        pct={task.progressPct}
                        completed={task.counts.completed}
                        total={task.counts.disciplineTasks}
                        showCount
                      />
                    ),
                  },
                ]}
              />
            );
          })}
        </PhoneCardList>
        <DesktopTable>
          <table className="w-full text-sm">
            <thead className="border-b border-[var(--border)] text-left text-xs uppercase tracking-wide text-[var(--brand-gray)]">
              <tr>
                <th className="px-3 py-2 font-semibold">Title</th>
                <th className="px-3 py-2 font-semibold">Disciplines</th>
                <th className="w-40 px-3 py-2 font-semibold">Progress</th>
                <th className="px-3 py-2 font-semibold">Deadline</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Priority</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((task) => {
                const soon = !task.isOverdue && isDueSoon(task.deadline);
                return (
                  <tr key={task.id} className="h-11 hover:bg-[var(--page-bg)]">
                    <td className="px-3">
                      <Link
                        href={`/tasks/${task.id}`}
                        className="inline-flex min-h-11 items-center font-semibold text-[var(--brand-primary)] hover:underline"
                      >
                        <CellText>{task.title}</CellText>
                      </Link>
                    </td>
                    <td className="px-3">
                      <span className="inline-flex items-center gap-1">
                        {task.disciplineSummary.slice(0, 4).map((item) => (
                          <DisciplineDot
                            key={item.disciplineId}
                            colorHex={item.colorHex}
                            code={item.code}
                          />
                        ))}
                        {task.disciplineSummary.length > 4 ? (
                          <span className="text-xs text-[var(--brand-gray)]">
                            +{task.disciplineSummary.length - 4}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-3">
                      <ProgressBar
                        pct={task.progressPct}
                        completed={task.counts.completed}
                        total={task.counts.disciplineTasks}
                        showCount
                      />
                    </td>
                    <td
                      className="px-3"
                      style={{
                        color: task.isOverdue
                          ? "var(--status-blocked)"
                          : soon
                            ? "var(--brand-stone)"
                            : "var(--brand-text)",
                      }}
                    >
                      {formatDate(task.deadline)}
                    </td>
                    <td className="px-3">
                      <StatusBadge status={task.effectiveStatus} overridden={task.hasOverride} />
                    </td>
                    <td className="px-3">
                      <PriorityFlag priority={task.priority} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DesktopTable>
        </>
      )}

      {canManage ? (
        <NewMainTaskDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          project={project}
          onOpenTeam={onOpenTeam}
        />
      ) : null}
    </div>
  );
}
