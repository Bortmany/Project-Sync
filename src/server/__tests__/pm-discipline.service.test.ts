// A project manager may also hold a discipline — optional, never required (13 Dec 2026). Proved
// against DATABASE_URL_TEST.
//
// Before this, a project created by one person alone was a dead end: the screens greyed out a project
// manager's Discipline box, so nobody was in any discipline and "New main task" could not be
// created. The server already allowed it; these tests pin down that it keeps doing so end to end —
// a solo project manager holding a discipline is saved, can be assigned the discipline task, sees it
// in My tasks and can be the discipline's lead — and that a project manager with NO discipline
// behaves exactly as before.

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { actorForUser, type ActorContext } from "@/server/actor";
import { listMyTasks } from "@/server/services/my-tasks";
import {
  createProject,
  getProjectForActor,
  upsertMember,
  upsertProjectDiscipline,
} from "@/server/services/projects";
import { createMainTask } from "@/server/services/tasks";
import { inThirtyDays, makeDiscipline, makeUser, resetDatabase } from "@/server/__tests__/harness";

let pm: ActorContext;
let mechId: string;

beforeEach(async () => {
  await resetDatabase();
  mechId = (await makeDiscipline("MECH")).id;
  const person = await makeUser({ name: "Solo Manager", role: "PROJECT_MANAGER" });
  pm = await actorForUser(person.id);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function soloProject(disciplineId: string | null, code = "SOLO-1") {
  const project = await createProject(pm, {
    name: "Solo project",
    code,
    description: "",
    startDate: null,
    targetDate: null,
    disciplineIds: [mechId],
    members: [{ userId: pm.userId, projectRole: "PROJECT_MANAGER", disciplineId }],
  });
  // The signed-in person is read afresh on every request; reading it again here picks up the new
  // project membership, as the next request after creating a project would.
  pm = await actorForUser(pm.userId);
  return project;
}

async function memberRow(projectId: string) {
  return prisma.projectMember.findUniqueOrThrow({
    where: { projectId_userId: { projectId, userId: pm.userId } },
    select: { projectRole: true, disciplineId: true },
  });
}

function mainTaskFor(projectId: string, assigneeId: string) {
  return createMainTask(pm, {
    projectId,
    title: "Pump skid package",
    description: "",
    priority: "MEDIUM",
    deadline: inThirtyDays(),
    disciplineTasks: [
      {
        disciplineId: mechId,
        title: "MECH — Pump skid package",
        assigneeId,
        deadline: inThirtyDays(),
        isMandatory: true,
        requiredDocuments: [],
      },
    ],
  });
}

describe("a project made by one person who is its project manager AND holds a discipline", () => {
  it("is saved with that person as project manager in that discipline", async () => {
    const project = await soloProject(mechId);
    expect(await memberRow(project.id)).toEqual({ projectRole: "PROJECT_MANAGER", disciplineId: mechId });
    const seen = await getProjectForActor(pm, project.id);
    expect(seen.members).toHaveLength(1);
    expect(seen.members[0]).toMatchObject({ userId: pm.userId, projectRole: "PROJECT_MANAGER", disciplineId: mechId });
  });

  it("lets that person be assigned the discipline task, and it shows in their My tasks", async () => {
    const project = await soloProject(mechId);
    const mainTask = await mainTaskFor(project.id, pm.userId);
    const tasks = await prisma.disciplineTask.findMany({
      where: { mainTaskId: mainTask.id },
      select: { assigneeId: true, disciplineId: true },
    });
    expect(tasks).toEqual([{ assigneeId: pm.userId, disciplineId: mechId }]);

    const mine = await listMyTasks(pm);
    expect(mine.tasks.map((task) => task.title)).toEqual(["MECH — Pump skid package"]);
  });

  it("lets that person lead the discipline (the Team tab's lead list offers them)", async () => {
    const project = await soloProject(mechId);
    await upsertProjectDiscipline(pm, { projectId: project.id, disciplineId: mechId, leadId: pm.userId });
    const seen = await getProjectForActor(pm, project.id);
    expect(seen.disciplines.find((row) => row.disciplineId === mechId)?.leadId).toBe(pm.userId);
  });

  it("keeps their project manager powers: they can still change their own discipline back to none", async () => {
    const project = await soloProject(mechId);
    await upsertMember(pm, {
      projectId: project.id,
      userId: pm.userId,
      projectRole: "PROJECT_MANAGER",
      disciplineId: null,
    });
    expect(await memberRow(project.id)).toEqual({ projectRole: "PROJECT_MANAGER", disciplineId: null });
  });
});

describe("a project manager with no discipline works exactly as before", () => {
  it("is saved with no discipline", async () => {
    const project = await soloProject(null);
    expect(await memberRow(project.id)).toEqual({ projectRole: "PROJECT_MANAGER", disciplineId: null });
  });

  it("can pick one up later from the Members list, and the role stays project manager", async () => {
    const project = await soloProject(null);
    await upsertMember(pm, {
      projectId: project.id,
      userId: pm.userId,
      projectRole: "PROJECT_MANAGER",
      disciplineId: mechId,
    });
    expect(await memberRow(project.id)).toEqual({ projectRole: "PROJECT_MANAGER", disciplineId: mechId });
  });
});
