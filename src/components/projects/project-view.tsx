// Project overview: the header block, then Tasks | Gantt | Documents | Team | Activity.

"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { setExternalSignoffRequired, updateProject } from "@/components/actions";
import { ProjectActivity } from "@/components/activity/activity-feeds";
import { AskTieloraProjectButton } from "@/components/ai/ask-tielora-entry";
import { ProjectDocumentsTab } from "@/components/documents/project-documents";
import { ProjectTimelineTab } from "@/components/gantt/timeline-tab";
import { ExportMenu } from "@/components/projects/export-menu";
import { ProjectBriefTab } from "@/components/projects/project-brief-tab";
import { ProjectStatusBadge } from "@/components/projects/projects-view";
import { ProjectTasksTab } from "@/components/projects/project-tasks-tab";
import { ProjectTeamTab } from "@/components/projects/project-team-tab";
import { fieldError, useAction } from "@/components/hooks/use-action";
import { isExternalUser, isManager, isManagerOn, useMe, useProject } from "@/components/hooks/use-api";
import { FavoriteStar } from "@/components/shell/favorite-star";
import { formatDateRange, toDateInputValue } from "@/components/format";
import {
  Breadcrumb,
  Button,
  DateInput,
  DisciplineDot,
  ErrorBanner,
  Field,
  Input,
  Modal,
  ProgressBar,
  Select,
  Skeleton,
  SkeletonRows,
  Tabs,
  Textarea,
} from "@/components/ui";
import {
  PROJECT_NAME_MAX,
  PROJECT_NAME_TOO_LONG_ANNOUNCEMENT,
  projectNameTooLong,
  type ProjectDTO,
  type ProjectStatusName,
} from "@/lib/zod-schemas";

export function EditProjectDialog({
  project,
  open,
  onClose,
}: {
  project: ProjectDTO;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { run, pending, error, fieldErrors, reset, clearFieldError } = useAction();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [status, setStatus] = useState<ProjectStatusName>(project.status);
  const [startDate, setStartDate] = useState(toDateInputValue(project.startDate));
  const [targetDate, setTargetDate] = useState(toDateInputValue(project.targetDate));
  const [signoff, setSignoff] = useState(project.externalSignoffRequired);

  // A cancelled edit forgets what was typed: opening the dialog again shows the saved project,
  // never abandoned text that looks as if it had been kept.
  function cancel() {
    reset();
    setName(project.name);
    setDescription(project.description);
    setStatus(project.status);
    setStartDate(toDateInputValue(project.startDate));
    setTargetDate(toDateInputValue(project.targetDate));
    setSignoff(project.externalSignoffRequired);
    onClose();
  }

  const dateOrderError =
    startDate && targetDate && targetDate < startDate
      ? "Deadline can't be before the start date."
      : undefined;
  // The server's own limit (src/lib/zod-schemas.ts), said as the person types rather than refused
  // after Save.
  const nameTooLong = projectNameTooLong(name);

  return (
    <Modal
      open={open}
      title="Edit project"
      onClose={cancel}
      footer={
        <div className="flex items-start gap-2">
          <Button variant="ghost" onClick={cancel}>
            Cancel
          </Button>
          <div className="flex flex-col items-end gap-1">
            <Button
              loading={pending}
              disabled={!name.trim() || Boolean(dateOrderError) || nameTooLong !== null}
              aria-describedby={nameTooLong ? "edit-project-save-reason" : undefined}
              onClick={() =>
                run(
                  async () => {
                    // The setting has its own action because it has its own audit line: turning a
                    // check off is a decision worth finding in the trail later.
                    if (signoff !== project.externalSignoffRequired) {
                      const toggled = await setExternalSignoffRequired({
                        projectId: project.id,
                        required: signoff,
                      });
                      if (!toggled.ok) return toggled;
                    }
                    return updateProject({
                      id: project.id,
                      name: name.trim(),
                      description: description.trim(),
                      status,
                      startDate: startDate ? new Date(startDate) : null,
                      targetDate: targetDate ? new Date(targetDate) : null,
                    });
                  },
                  {
                    success: "Project updated.",
                    failure: "Couldn't save these changes. Try again.",
                    onSuccess: () => {
                      void queryClient.invalidateQueries({ queryKey: ["project", project.id] });
                      void queryClient.invalidateQueries({ queryKey: ["projects"] });
                      onClose();
                    },
                  },
                )
              }
            >
              Save changes
            </Button>
            {/* What a greyed-out Save is waiting for, tied to it — as New project's Next does. */}
            {nameTooLong ? (
              <span id="edit-project-save-reason" className="text-right text-xs text-[var(--brand-gray)]">
                Shorten the name to continue.
              </span>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message="Couldn't save these changes. Try again." /> : null}
        <Field
          label="Name"
          counter={{ text: `${name.trim().length} / ${PROJECT_NAME_MAX}`, over: nameTooLong !== null }}
          error={fieldError(fieldErrors, "name") ?? nameTooLong ?? undefined}
          errorAnnouncement={
            !fieldError(fieldErrors, "name") && nameTooLong ? PROJECT_NAME_TOO_LONG_ANNOUNCEMENT : undefined
          }
        >
          <Input
            value={name}
            onChange={(event) => {
              clearFieldError("name");
              setName(event.target.value);
            }}
          />
        </Field>
        <Field label="Code" hint="The project code can't be changed after creation.">
          <Input value={project.code} disabled readOnly />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Start date">
            <DateInput value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </Field>
          <Field label="Deadline" error={dateOrderError}>
            <DateInput
              value={targetDate}
              min={startDate || undefined}
              onChange={(event) => setTargetDate(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Status">
          <Select
            value={status}
            onChange={(event) => setStatus(event.target.value as ProjectStatusName)}
          >
            <option value="ACTIVE">Active</option>
            <option value="ON_HOLD">On hold</option>
            <option value="COMPLETED">Completed</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
        </Field>
        <Field label="Description">
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <Field
          label="External contractors"
          hint="With this on, work a contractor marks finished waits for someone here to sign it off."
        >
          <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--brand-ink)]">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--brand-primary)]"
              checked={signoff}
              onChange={(event) => setSignoff(event.target.checked)}
            />
            Require an internal sign-off
          </label>
        </Field>
      </div>
    </Modal>
  );
}

/** "2 main tasks and 5 discipline tasks are past their deadline." — both kinds named in words. */
function lateHint(main: number, discipline: number): string {
  const count = (n: number, one: string) => (n === 0 ? `no ${one}s` : `${n} ${one}${n === 1 ? "" : "s"}`);
  return `${count(main, "main task")} and ${count(discipline, "discipline task")} are past their deadline.`;
}

export function ProjectView({
  projectId,
  askTielora = false,
}: {
  projectId: string;
  /**
   * Decided by the SERVER for this person (key set, company switch on, internal role). A contractor's
   * page is built with this false, so the button is not drawn: not hidden, not there.
   */
  askTielora?: boolean;
}) {
  const me = useMe();
  const project = useProject(projectId);
  const [editOpen, setEditOpen] = useState(false);
  // Which tab is showing, held here so "Open the Team tab" in New main task can switch to Team.
  const [tab, setTab] = useState("tasks");

  if (project.isError) {
    return (
      <ErrorBanner
        message="Couldn't load this project. Try refreshing the page."
        onRetry={() => void project.refetch()}
      />
    );
  }

  if (project.isPending || !project.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-3 w-40" />
        <Skeleton className="h-7 w-80" />
        <Skeleton className="h-3 w-64" />
        <SkeletonRows rows={6} />
      </div>
    );
  }

  const data = project.data;
  const canManage = isManager(me.data);
  // A contractor sees the work assigned to them and its documents. The team roster, the project
  // brief and the whole-project activity trail are the company's — the server refuses them too.
  const external = isExternalUser(me.data);

  return (
    <div className="space-y-5">
      <Breadcrumb items={[{ label: "Projects", href: "/projects" }, { label: data.name }]} />

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* A name of up to 200 characters with no spaces wraps instead of running off screen. */}
          <h1 className="min-w-0 break-words [overflow-wrap:anywhere] text-2xl font-semibold text-[var(--brand-primary)]">
            {data.name}
          </h1>
          <span className="rounded-full bg-[var(--page-bg)] px-2 py-0.5 text-xs text-[var(--brand-text)]">
            {data.code}
          </span>
          <ProjectStatusBadge status={data.status} />
          <FavoriteStar targetType="PROJECT" targetId={data.id} />
          {/* The action row: its own row on a phone, the far right of the name line on a laptop.
              The Export error line lands directly under it. Contractors get no Export at all. */}
          {me.data && (canManage || !external) ? (
            <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:justify-end">
              {canManage ? (
                <Button variant="ghost" className="min-h-11" onClick={() => setEditOpen(true)}>
                  Edit
                </Button>
              ) : null}
              {askTielora && !external ? <AskTieloraProjectButton project={data} /> : null}
              <ExportMenu projectId={data.id} projectCode={data.code} />
            </div>
          ) : null}
        </div>

        <div className="max-w-md space-y-1">
          <p className="text-sm text-[var(--brand-text)]">
            {data.counts.completed} of {data.counts.mainTasks} main tasks complete ·{" "}
            {data.progressPct}%
          </p>
          <ProgressBar pct={data.progressPct} />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--brand-text)]">
          <span>{formatDateRange(data.startDate, data.targetDate)}</span>
          <span className="inline-flex items-center gap-1">
            {data.disciplines.map((discipline) => (
              <DisciplineDot
                key={discipline.id}
                colorHex={discipline.colorHex}
                code={discipline.code}
              />
            ))}
          </span>
          {data.counts.lateMain + data.counts.lateDiscipline > 0 ? (
            <span
              className="font-semibold text-[var(--status-blocked)]"
              title={lateHint(data.counts.lateMain, data.counts.lateDiscipline)}
            >
              {data.counts.lateMain + data.counts.lateDiscipline} late
            </span>
          ) : null}
        </div>
      </header>

      {external ? (
        <p className="rounded-[var(--radius)] border border-[var(--border)] bg-white px-4 py-3 text-sm text-[var(--brand-text)]">
          You are working on this project as an external contractor, so this page shows the tasks
          assigned to you and nothing else.
        </p>
      ) : null}

      <Tabs
        activeId={tab}
        onChange={setTab}
        items={[
          {
            id: "tasks",
            label: external ? "Your tasks" : "Tasks",
            content: (
              <ProjectTasksTab
                project={data}
                canManage={canManage}
                onOpenTeam={external ? undefined : () => setTab("team")}
              />
            ),
          },
          {
            id: "gantt",
            label: "Timeline",
            content: <ProjectTimelineTab project={data} />,
          },
          ...(external
            ? []
            : [
                {
                  id: "brief",
                  label: "Brief",
                  content: <ProjectBriefTab project={data} />,
                },
              ]),
          {
            id: "documents",
            label: "Documents",
            content: (
              <ProjectDocumentsTab
                project={data}
                canDelete={isManagerOn(me.data, data)}
                me={me.data}
              />
            ),
          },
          ...(external
            ? []
            : [
                {
                  id: "team",
                  label: "Team",
                  content: <ProjectTeamTab project={data} canManage={canManage} />,
                },
                {
                  id: "activity",
                  label: "Activity",
                  content: <ProjectActivity projectId={data.id} />,
                },
              ]),
        ]}
      />

      {canManage ? (
        <EditProjectDialog project={data} open={editOpen} onClose={() => setEditOpen(false)} />
      ) : null}
    </div>
  );
}
