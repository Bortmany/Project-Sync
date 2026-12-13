// Authorisation tests: every role against every action, so nobody quietly gains a power they should not have.

import { describe, expect, it } from "vitest";
import {
  ForbiddenError,
  HIDDEN_REFUSAL_MESSAGE,
  PERMISSION_MATRIX,
  assertCan,
  can,
  forbidden,
  type Action,
  type Actor,
  type PermissionContext,
} from "@/lib/permissions";

const ORG = "org-1";
const OTHER_ORG = "org-2";
const PROJECT = "proj-1";
const OTHER_PROJECT = "proj-2";
const MECH = "disc-mech";
const ELEC = "disc-elec";

const ALL_ACTIONS: Action[] = [
  "CREATE_PROJECT",
  "EDIT_PROJECT",
  "DELETE_PROJECT",
  "MANAGE_MEMBERS",
  "MANAGE_PROJECT_DISCIPLINES",
  "CREATE_MAIN_TASK",
  "EDIT_MAIN_TASK",
  "DELETE_MAIN_TASK",
  "OVERRIDE_MAIN_TASK_STATUS",
  "CREATE_DISCIPLINE_TASK",
  "EDIT_DISCIPLINE_TASK",
  "ASSIGN_DISCIPLINE_TASK",
  "UPDATE_DISCIPLINE_TASK_STATUS",
  "COMPLETE_DISCIPLINE_TASK",
  "UPLOAD_DOCUMENT",
  "DELETE_DOCUMENT",
  "COMMENT",
  "MANAGE_USERS",
  "MANAGE_DISCIPLINES",
  "MANAGE_INTEGRATIONS",
  "EXPORT_ORG",
  "DELETE_ORG",
  "MANAGE_BILLING",
  "POST_ANNOUNCEMENT",
  "POST_BOARD",
  "VIEW_PROJECT",
];

/**
 * Starting a noticeboard post. Kept out of the big table's allowed sets on purpose: every case
 * there names a project AND a discipline, and a post has exactly ONE audience — so the answer is
 * always "no" to a context like that, whoever is asking. The audience rules have their own
 * describe block at the bottom of this file.
 */
const POST_ACTIONS: Action[] = ["POST_ANNOUNCEMENT", "POST_BOARD"];

const admin: Actor = { userId: "u-admin", orgId: ORG, role: "ADMIN", memberships: [] };

const pm: Actor = {
  userId: "u-pm",
  orgId: ORG,
  role: "PROJECT_MANAGER",
  memberships: [{ projectId: PROJECT, projectRole: "PROJECT_MANAGER" }],
};

const lead: Actor = {
  userId: "u-lead",
  orgId: ORG,
  role: "DISCIPLINE_LEAD",
  memberships: [{ projectId: PROJECT, projectRole: "DISCIPLINE_LEAD", disciplineId: MECH }],
};

const engineer: Actor = {
  userId: "u-eng",
  orgId: ORG,
  role: "ENGINEER",
  memberships: [{ projectId: PROJECT, projectRole: "ENGINEER", disciplineId: MECH }],
};

const outsider: Actor = { userId: "u-out", orgId: ORG, role: "ENGINEER", memberships: [] };

/** A contractor from another company, invited onto one project to deliver one task. */
const contractor: Actor = {
  userId: "u-ext",
  orgId: ORG,
  role: "EXTERNAL",
  memberships: [{ projectId: PROJECT, projectRole: "EXTERNAL" }],
};

/**
 * The same contractor with a ProjectMember row that says PROJECT_MANAGER — the shape a bad edit, a
 * stale row or a hand-written database change would leave behind. Nothing about the answer changes.
 */
const escalatedContractor: Actor = {
  ...contractor,
  memberships: [{ projectId: PROJECT, projectRole: "PROJECT_MANAGER", disciplineId: MECH }],
};

/** ctx used for the table test: own project, own discipline, own assignment. */
const ownCtx: PermissionContext = { projectId: PROJECT, orgId: ORG, disciplineId: MECH };

describe("admin", () => {
  it("may do everything, in any project, member or not", () => {
    for (const action of ALL_ACTIONS) {
      expect(can(admin, action, { projectId: OTHER_PROJECT, orgId: ORG })).toBe(true);
    }
  });
});

describe("project manager", () => {
  // Posting is left out here for the same reason it is left out of the big table: `ownCtx` names a
  // project AND a discipline, which is two audiences, and a post has one. See "the noticeboard".
  const allowedInOwnProject: Action[] = ALL_ACTIONS.filter(
    (action) =>
      action !== "MANAGE_USERS" &&
      action !== "MANAGE_DISCIPLINES" &&
      action !== "MANAGE_INTEGRATIONS" &&
      action !== "EXPORT_ORG" &&
      action !== "DELETE_ORG" &&
      action !== "MANAGE_BILLING" &&
      !POST_ACTIONS.includes(action),
  );

  it("may run everything inside their own project", () => {
    for (const action of allowedInOwnProject) {
      expect({ action, allowed: can(pm, action, { ...ownCtx, assigneeId: "someone-else" }) }).toEqual({
        action,
        allowed: true,
      });
    }
  });

  it("may never manage users, disciplines or chat integrations, or export or delete the company", () => {
    expect(can(pm, "MANAGE_USERS", ownCtx)).toBe(false);
    expect(can(pm, "MANAGE_DISCIPLINES", ownCtx)).toBe(false);
    expect(can(pm, "MANAGE_INTEGRATIONS", ownCtx)).toBe(false);
    expect(can(pm, "EXPORT_ORG", ownCtx)).toBe(false);
    expect(can(pm, "DELETE_ORG", ownCtx)).toBe(false);
    expect(can(pm, "MANAGE_BILLING", ownCtx)).toBe(false);
  });

  it("may not touch a project they do not belong to", () => {
    for (const action of allowedInOwnProject.filter((a) => a !== "CREATE_PROJECT")) {
      expect({ action, allowed: can(pm, action, { projectId: OTHER_PROJECT, orgId: ORG }) }).toEqual({
        action,
        allowed: false,
      });
    }
  });

  it("may start a new project", () => {
    expect(can(pm, "CREATE_PROJECT", {})).toBe(true);
  });

  it("holding a discipline neither widens nor narrows what they may do (Dec 2026: optional for a PM)", () => {
    const pmWithDiscipline: Actor = {
      ...pm,
      memberships: [{ projectId: PROJECT, projectRole: "PROJECT_MANAGER", disciplineId: MECH }],
    };
    const contexts: PermissionContext[] = [
      {},
      { ...ownCtx, assigneeId: "someone-else" },
      { ...ownCtx, disciplineId: ELEC, assigneeId: "someone-else" },
      { ...ownCtx, assigneeId: pm.userId },
      { projectId: OTHER_PROJECT, orgId: ORG },
      { projectId: PROJECT, orgId: OTHER_ORG },
    ];
    for (const ctx of contexts) {
      for (const action of ALL_ACTIONS) {
        expect({ action, ctx, allowed: can(pmWithDiscipline, action, ctx) }).toEqual({
          action,
          ctx,
          allowed: can(pm, action, ctx),
        });
      }
    }
  });
});

describe("discipline lead", () => {
  const allowed: Action[] = [
    "VIEW_PROJECT",
    "COMMENT",
    "UPLOAD_DOCUMENT",
    "ASSIGN_DISCIPLINE_TASK",
    "UPDATE_DISCIPLINE_TASK_STATUS",
    "COMPLETE_DISCIPLINE_TASK",
  ];

  it("may do their discipline's work inside their project", () => {
    for (const action of allowed) {
      expect({ action, allowed: can(lead, action, ownCtx) }).toEqual({ action, allowed: true });
    }
  });

  it("may not do anything else", () => {
    for (const action of ALL_ACTIONS.filter((a) => !allowed.includes(a))) {
      expect({ action, allowed: can(lead, action, ownCtx) }).toEqual({ action, allowed: false });
    }
  });

  it("may not assign or complete work in another discipline", () => {
    expect(can(lead, "ASSIGN_DISCIPLINE_TASK", { projectId: PROJECT, orgId: ORG, disciplineId: ELEC })).toBe(false);
    expect(can(lead, "COMPLETE_DISCIPLINE_TASK", { projectId: PROJECT, orgId: ORG, disciplineId: ELEC })).toBe(false);
  });

  it("may not work in a project they do not belong to", () => {
    expect(can(lead, "VIEW_PROJECT", { projectId: OTHER_PROJECT, orgId: ORG })).toBe(false);
    expect(can(lead, "ASSIGN_DISCIPLINE_TASK", { projectId: OTHER_PROJECT, orgId: ORG, disciplineId: MECH })).toBe(
      false,
    );
  });
});

describe("engineer", () => {
  const ownTask: PermissionContext = { projectId: PROJECT, orgId: ORG, disciplineId: MECH, assigneeId: "u-eng" };
  const someoneElsesTask: PermissionContext = {
    projectId: PROJECT,
    orgId: ORG,
    disciplineId: MECH,
    assigneeId: "u-other",
  };

  it("may view and comment on their project", () => {
    expect(can(engineer, "VIEW_PROJECT", { projectId: PROJECT, orgId: ORG })).toBe(true);
    expect(can(engineer, "COMMENT", { projectId: PROJECT, orgId: ORG })).toBe(true);
  });

  it("may update, complete and upload on a task assigned to them", () => {
    expect(can(engineer, "UPDATE_DISCIPLINE_TASK_STATUS", ownTask)).toBe(true);
    expect(can(engineer, "COMPLETE_DISCIPLINE_TASK", ownTask)).toBe(true);
    expect(can(engineer, "UPLOAD_DOCUMENT", ownTask)).toBe(true);
  });

  it("may not touch a task assigned to somebody else", () => {
    expect(can(engineer, "UPDATE_DISCIPLINE_TASK_STATUS", someoneElsesTask)).toBe(false);
    expect(can(engineer, "COMPLETE_DISCIPLINE_TASK", someoneElsesTask)).toBe(false);
    expect(can(engineer, "UPLOAD_DOCUMENT", someoneElsesTask)).toBe(false);
  });

  it("may not touch a task with no assignee at all", () => {
    expect(can(engineer, "COMPLETE_DISCIPLINE_TASK", { projectId: PROJECT, orgId: ORG })).toBe(false);
  });

  it("may not manage anything", () => {
    const forbidden: Action[] = ALL_ACTIONS.filter(
      (action) =>
        !["VIEW_PROJECT", "COMMENT", "UPDATE_DISCIPLINE_TASK_STATUS", "COMPLETE_DISCIPLINE_TASK", "UPLOAD_DOCUMENT"].includes(
          action,
        ),
    );
    for (const action of forbidden) {
      expect({ action, allowed: can(engineer, action, ownTask) }).toEqual({ action, allowed: false });
    }
  });
});

describe("non-member", () => {
  it("cannot even view the project", () => {
    expect(can(outsider, "VIEW_PROJECT", { projectId: PROJECT, orgId: ORG })).toBe(false);
  });

  it("is denied every action on that project", () => {
    for (const action of ALL_ACTIONS) {
      expect({ action, allowed: can(outsider, action, { projectId: PROJECT, orgId: ORG, assigneeId: "u-out" }) }).toEqual(
        { action, allowed: false },
      );
    }
  });
});

describe("the project role always wins inside a project", () => {
  it("treats an engineer who manages a project as a project manager there", () => {
    const actor: Actor = {
      userId: "u-mixed",
      orgId: ORG,
      role: "ENGINEER",
      memberships: [{ projectId: PROJECT, projectRole: "PROJECT_MANAGER" }],
    };
    expect(can(actor, "CREATE_MAIN_TASK", { projectId: PROJECT, orgId: ORG })).toBe(true);
    expect(can(actor, "MANAGE_USERS", { projectId: PROJECT, orgId: ORG })).toBe(false);
  });

  it("restricts a global project manager added to a project as an engineer", () => {
    const actor: Actor = {
      userId: "u-demoted",
      orgId: ORG,
      role: "PROJECT_MANAGER",
      memberships: [{ projectId: PROJECT, projectRole: "ENGINEER", disciplineId: MECH }],
    };
    expect(can(actor, "OVERRIDE_MAIN_TASK_STATUS", { projectId: PROJECT, orgId: ORG })).toBe(false);
    expect(can(actor, "DELETE_PROJECT", { projectId: PROJECT, orgId: ORG })).toBe(false);
    expect(can(actor, "MANAGE_MEMBERS", { projectId: PROJECT, orgId: ORG })).toBe(false);
    // Their own assigned work still behaves like an engineer's.
    expect(
      can(actor, "COMPLETE_DISCIPLINE_TASK", { projectId: PROJECT, orgId: ORG, assigneeId: "u-demoted" }),
    ).toBe(true);
  });
});

describe("the organisation boundary is absolute", () => {
  it("denies every action on another company's project, to every role, administrators included", () => {
    const theirProject: PermissionContext = {
      projectId: PROJECT,
      orgId: OTHER_ORG,
      disciplineId: MECH,
      assigneeId: "u-eng",
    };

    for (const actor of [admin, pm, lead, engineer, outsider]) {
      for (const action of ALL_ACTIONS) {
        expect({ who: actor.userId, action, allowed: can(actor, action, theirProject) }).toEqual({
          who: actor.userId,
          action,
          allowed: false,
        });
      }
    }
  });

  it("still allows the very same checks inside the actor's own company", () => {
    expect(can(admin, "DELETE_PROJECT", { projectId: PROJECT, orgId: ORG })).toBe(true);
    expect(can(pm, "CREATE_MAIN_TASK", { projectId: PROJECT, orgId: ORG })).toBe(true);
  });

  it("refuses an administrator whose membership somehow names another company's project", () => {
    // The impossible case, in case a bug ever makes it possible: a stale membership row cannot
    // become a way in, because the organisation is checked before any role is considered.
    const strayAdmin: Actor = {
      userId: "u-stray",
      orgId: ORG,
      role: "ADMIN",
      memberships: [{ projectId: PROJECT, projectRole: "ADMIN" }],
    };
    expect(can(strayAdmin, "VIEW_PROJECT", { projectId: PROJECT, orgId: OTHER_ORG })).toBe(false);
    expect(() =>
      assertCan(strayAdmin, "VIEW_PROJECT", { projectId: PROJECT, orgId: OTHER_ORG }),
    ).toThrow(ForbiddenError);
  });
});

/**
 * The whole matrix in one place: every case × every action, with the allowed set written out.
 * The tests above read like sentences; this one is the exhaustive backstop — if a new action is
 * added to the Action union, ALL_ACTIONS has to grow and every case below has to say yes or no to
 * it, so nobody can quietly inherit a power by adding an entry to a list in permissions.ts.
 */
type MatrixCase = {
  who: string;
  actor: Actor;
  ctx: PermissionContext;
  allowed: Action[];
};

const EVERYTHING_BUT_ADMIN_ONLY: Action[] = ALL_ACTIONS.filter(
  (action) =>
    action !== "MANAGE_USERS" &&
    action !== "MANAGE_DISCIPLINES" &&
    action !== "MANAGE_INTEGRATIONS" &&
    action !== "EXPORT_ORG" &&
    action !== "DELETE_ORG" &&
    action !== "MANAGE_BILLING" &&
    !POST_ACTIONS.includes(action),
);
const MEMBER_ONLY: Action[] = ["VIEW_PROJECT", "COMMENT"];
const LEAD_IN_OWN_DISCIPLINE: Action[] = [
  ...MEMBER_ONLY,
  "UPLOAD_DOCUMENT",
  "ASSIGN_DISCIPLINE_TASK",
  "UPDATE_DISCIPLINE_TASK_STATUS",
  "COMPLETE_DISCIPLINE_TASK",
];
const ENGINEER_ON_OWN_TASK: Action[] = [
  ...MEMBER_ONLY,
  "UPDATE_DISCIPLINE_TASK_STATUS",
  "COMPLETE_DISCIPLINE_TASK",
  "UPLOAD_DOCUMENT",
];

const MATRIX: MatrixCase[] = [
  {
    who: "an administrator, on a project they are not even a member of",
    actor: admin,
    ctx: { projectId: OTHER_PROJECT, orgId: ORG, disciplineId: ELEC, assigneeId: "somebody-else" },
    // Everything except starting a post: this context names a project and a discipline at once,
    // which is two audiences, and a post has one. Even an administrator is told no to that.
    allowed: ALL_ACTIONS.filter((action) => !POST_ACTIONS.includes(action)),
  },
  {
    who: "a project manager inside their own project",
    actor: pm,
    ctx: { ...ownCtx, assigneeId: "somebody-else" },
    allowed: EVERYTHING_BUT_ADMIN_ONLY,
  },
  {
    who: "a project manager looking at a project they are not on",
    actor: pm,
    ctx: { projectId: OTHER_PROJECT, orgId: ORG, disciplineId: MECH, assigneeId: "u-pm" },
    allowed: ["CREATE_PROJECT"],
  },
  {
    who: "a discipline lead, in their own discipline",
    actor: lead,
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: MECH },
    allowed: LEAD_IN_OWN_DISCIPLINE,
  },
  {
    who: "a discipline lead, looking at another discipline's work",
    actor: lead,
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: ELEC, assigneeId: "u-lead" },
    allowed: [...MEMBER_ONLY, "UPLOAD_DOCUMENT"],
  },
  {
    who: "a discipline lead whose membership carries no discipline at all",
    actor: {
      userId: "u-lead-nodisc",
      orgId: ORG,
      role: "DISCIPLINE_LEAD",
      memberships: [{ projectId: PROJECT, projectRole: "DISCIPLINE_LEAD", disciplineId: null }],
    },
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: MECH },
    allowed: [...MEMBER_ONLY, "UPLOAD_DOCUMENT"],
  },
  {
    who: "an engineer on a task assigned to them",
    actor: engineer,
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: MECH, assigneeId: "u-eng" },
    allowed: ENGINEER_ON_OWN_TASK,
  },
  {
    who: "an engineer on a colleague's task",
    actor: engineer,
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: MECH, assigneeId: "u-someone-else" },
    allowed: MEMBER_ONLY,
  },
  {
    who: "a global engineer who runs this particular project",
    actor: {
      userId: "u-eng-pm",
      orgId: ORG,
      role: "ENGINEER",
      memberships: [{ projectId: PROJECT, projectRole: "PROJECT_MANAGER" }],
    },
    ctx: { ...ownCtx, assigneeId: "somebody-else" },
    // No CREATE_PROJECT: starting a project is a global power, and globally they are an engineer.
    allowed: EVERYTHING_BUT_ADMIN_ONLY.filter((action) => action !== "CREATE_PROJECT"),
  },
  {
    who: "a global project manager who joined this project as an engineer",
    actor: {
      userId: "u-pm-eng",
      orgId: ORG,
      role: "PROJECT_MANAGER",
      memberships: [{ projectId: PROJECT, projectRole: "ENGINEER", disciplineId: MECH }],
    },
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: MECH, assigneeId: "u-pm-eng" },
    allowed: [...ENGINEER_ON_OWN_TASK, "CREATE_PROJECT"],
  },
  {
    who: "a global project manager who joined this project as a discipline lead",
    actor: {
      userId: "u-pm-lead",
      orgId: ORG,
      role: "PROJECT_MANAGER",
      memberships: [{ projectId: PROJECT, projectRole: "DISCIPLINE_LEAD", disciplineId: MECH }],
    },
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: MECH },
    allowed: [...LEAD_IN_OWN_DISCIPLINE, "CREATE_PROJECT"],
  },
  {
    who: "somebody who is on no project at all",
    actor: outsider,
    ctx: { projectId: PROJECT, orgId: ORG, disciplineId: MECH, assigneeId: "u-out" },
    allowed: [],
  },
  {
    who: "anybody at all, with no project named",
    actor: engineer,
    ctx: {},
    allowed: [],
  },
];

describe("the whole permission matrix", () => {
  for (const testCase of MATRIX) {
    it(`says exactly what ${testCase.who} may do`, () => {
      const answers = ALL_ACTIONS.map((action) => ({
        action,
        allowed: can(testCase.actor, action, testCase.ctx),
      }));
      const expected = ALL_ACTIONS.map((action) => ({
        action,
        allowed: testCase.allowed.includes(action),
      }));
      expect(answers).toEqual(expected);
    });
  }

  it("covers every action in the union — a new action cannot slip past the table", () => {
    // ALL_ACTIONS is hand-written; this keeps it honest against the shipped matrix map.
    const fromMatrix = new Set<Action>([
      ...PERMISSION_MATRIX.ADMIN.always,
      ...PERMISSION_MATRIX.ADMIN.conditional,
    ]);
    // ASK_ASSISTANT is deliberately not in the project-scoped table above (it names no project);
    // it has its own describe block at the bottom of this file.
    expect([...fromMatrix].sort()).toEqual([...ALL_ACTIONS, "ASK_ASSISTANT" as Action].sort());
  });

  it("keeps the UI hint map inside what the server would actually allow", () => {
    for (const [role, hints] of Object.entries(PERMISSION_MATRIX)) {
      for (const action of hints.always) {
        const actor: Actor = { userId: "u-hint", orgId: ORG, role: role as Actor["role"], memberships: [] };
        expect({ role, action, allowed: can(actor, action, { projectId: PROJECT, orgId: ORG }) }).toEqual({
          role,
          action,
          allowed: true,
        });
      }
    }
  });
});

describe("external contractor", () => {
  const OWN = { projectId: PROJECT, orgId: ORG, disciplineId: MECH, assigneeId: "u-ext" };

  it("may do their own assigned work: status, completion, uploads and comments", () => {
    for (const action of [
      "UPDATE_DISCIPLINE_TASK_STATUS",
      "COMPLETE_DISCIPLINE_TASK",
      "UPLOAD_DOCUMENT",
      "COMMENT",
    ] as Action[]) {
      expect({ action, allowed: can(contractor, action, OWN) }).toEqual({ action, allowed: true });
    }
  });

  it("may see the project they hold work on", () => {
    expect(can(contractor, "VIEW_PROJECT", { projectId: PROJECT, orgId: ORG })).toBe(true);
    expect(can(contractor, "VIEW_PROJECT", { projectId: OTHER_PROJECT, orgId: ORG })).toBe(false);
  });

  it("may do NOTHING on somebody else's task — commenting included", () => {
    const somebodyElses = { ...OWN, assigneeId: "u-eng" };
    for (const action of [
      "UPDATE_DISCIPLINE_TASK_STATUS",
      "COMPLETE_DISCIPLINE_TASK",
      "UPLOAD_DOCUMENT",
      "COMMENT",
    ] as Action[]) {
      expect({ action, allowed: can(contractor, action, somebodyElses) }).toEqual({
        action,
        allowed: false,
      });
    }
  });

  it("is tighter than an engineer: an engineer may comment anywhere on their project, a contractor may not", () => {
    const projectWide = { projectId: PROJECT, orgId: ORG };
    expect(can(engineer, "COMMENT", projectWide)).toBe(true);
    expect(can(contractor, "COMMENT", projectWide)).toBe(false);
  });

  it("never gets a single managing, creating, editing, deleting or overriding action", () => {
    const forbidden = ALL_ACTIONS.filter(
      (action) =>
        action !== "VIEW_PROJECT" &&
        action !== "COMMENT" &&
        action !== "UPDATE_DISCIPLINE_TASK_STATUS" &&
        action !== "COMPLETE_DISCIPLINE_TASK" &&
        action !== "UPLOAD_DOCUMENT",
    );
    for (const action of forbidden) {
      expect({ action, allowed: can(contractor, action, OWN) }).toEqual({ action, allowed: false });
    }
    expect(can(contractor, "CREATE_PROJECT")).toBe(false);
  });

  it("cannot be escalated by a project role: a PROJECT_MANAGER membership row changes nothing", () => {
    for (const action of ALL_ACTIONS.filter((candidate) => candidate !== "VIEW_PROJECT")) {
      const allowed = can(escalatedContractor, action, { projectId: PROJECT, orgId: ORG, disciplineId: MECH });
      expect({ action, allowed }).toEqual({ action, allowed: false });
    }
    // Their own work still works, and only their own work.
    expect(
      can(escalatedContractor, "COMPLETE_DISCIPLINE_TASK", { ...OWN, assigneeId: "u-ext" }),
    ).toBe(true);
    expect(
      can(escalatedContractor, "COMPLETE_DISCIPLINE_TASK", { ...OWN, assigneeId: "u-eng" }),
    ).toBe(false);
  });

  it("is refused across companies like everybody else", () => {
    expect(can(contractor, "VIEW_PROJECT", { projectId: PROJECT, orgId: OTHER_ORG })).toBe(false);
    expect(can(contractor, "COMMENT", { ...OWN, orgId: OTHER_ORG })).toBe(false);
  });
});

/**
 * The noticeboard, audience by audience. Three audiences (the whole company, one project, one
 * department) × the roles that might reach for each × the company's own broadcast setting.
 */
describe("the noticeboard", () => {
  const everyone = (policy?: "ADMIN_ONLY" | "ADMIN_PM" | "ADMIN_PM_LEAD"): PermissionContext =>
    policy ? { orgId: ORG, broadcastPolicy: policy } : { orgId: ORG };
  const ownProject: PermissionContext = { projectId: PROJECT, orgId: ORG };
  const otherProject: PermissionContext = { projectId: OTHER_PROJECT, orgId: ORG };
  const ownDiscipline: PermissionContext = { orgId: ORG, disciplineId: MECH };
  const otherDiscipline: PermissionContext = { orgId: ORG, disciplineId: ELEC };

  it("lets an administrator post to any single audience in their own company", () => {
    for (const action of POST_ACTIONS) {
      expect(can(admin, action, everyone())).toBe(true);
      expect(can(admin, action, otherProject)).toBe(true);
      expect(can(admin, action, otherDiscipline)).toBe(true);
      // Another company's project, even for an administrator: no.
      expect(can(admin, action, { projectId: PROJECT, orgId: OTHER_ORG })).toBe(false);
    }
  });

  it("answers the company-wide audience from the company's own setting", () => {
    for (const action of POST_ACTIONS) {
      // Administrators, whatever the setting says.
      expect(can(admin, action, everyone("ADMIN_ONLY"))).toBe(true);

      expect(can(pm, action, everyone("ADMIN_ONLY"))).toBe(false);
      expect(can(pm, action, everyone("ADMIN_PM"))).toBe(true);
      expect(can(pm, action, everyone("ADMIN_PM_LEAD"))).toBe(true);

      expect(can(lead, action, everyone("ADMIN_ONLY"))).toBe(false);
      expect(can(lead, action, everyone("ADMIN_PM"))).toBe(false);
      expect(can(lead, action, everyone("ADMIN_PM_LEAD"))).toBe(true);

      // An engineer is in none of the three, ever.
      expect(can(engineer, action, everyone("ADMIN_PM_LEAD"))).toBe(false);
      // No setting passed reads as the default, "administrators and project managers".
      expect(can(pm, action, everyone())).toBe(true);
      expect(can(lead, action, everyone())).toBe(false);
    }
  });

  it("gives a project's board to its own managers only", () => {
    for (const action of POST_ACTIONS) {
      expect(can(pm, action, ownProject)).toBe(true);
      expect(can(pm, action, otherProject)).toBe(false);
      expect(can(lead, action, ownProject)).toBe(false);
      expect(can(engineer, action, ownProject)).toBe(false);
    }
  });

  it("gives a department's board to its own lead only", () => {
    for (const action of POST_ACTIONS) {
      expect(can(lead, action, ownDiscipline)).toBe(true);
      expect(can(lead, action, otherDiscipline)).toBe(false);
      expect(can(engineer, action, ownDiscipline)).toBe(false);
      expect(can(pm, action, ownDiscipline)).toBe(false);
    }
  });

  it("refuses a contractor every audience, including the project they work on", () => {
    for (const action of POST_ACTIONS) {
      expect(can(contractor, action, everyone("ADMIN_PM_LEAD"))).toBe(false);
      expect(can(contractor, action, ownProject)).toBe(false);
      expect(can(contractor, action, ownDiscipline)).toBe(false);
      // And a stale ProjectMember row saying PROJECT_MANAGER changes nothing.
      expect(can(escalatedContractor, action, ownProject)).toBe(false);
    }
  });

  it("refuses a post that names two audiences at once, whoever is asking", () => {
    const both: PermissionContext = { projectId: PROJECT, orgId: ORG, disciplineId: MECH };
    for (const action of POST_ACTIONS) {
      expect(can(admin, action, both)).toBe(false);
      expect(can(pm, action, both)).toBe(false);
      expect(can(lead, action, both)).toBe(false);
    }
  });
});

describe("assertCan", () => {
  it("stays quiet when the answer is yes", () => {
    expect(() => assertCan(admin, "DELETE_PROJECT", { projectId: PROJECT, orgId: ORG })).not.toThrow();
  });

  it("throws a typed error with plain-English wording when the answer is no", () => {
    try {
      assertCan(engineer, "DELETE_PROJECT", { projectId: PROJECT, orgId: ORG });
      throw new Error("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).action).toBe("DELETE_PROJECT");
      expect((error as ForbiddenError).message).toBe("You do not have permission to do that.");
    }
  });
});

describe("Ask Tielora (ASK_ASSISTANT)", () => {
  it("is open to every internal role with no project named, and to nobody in another company", () => {
    for (const who of [admin, pm, lead, engineer, outsider]) {
      expect({ role: who.role, allowed: can(who, "ASK_ASSISTANT") }).toEqual({ role: who.role, allowed: true });
      expect(can(who, "ASK_ASSISTANT", { orgId: OTHER_ORG })).toBe(false);
    }
  });

  it("is refused to a contractor, whatever they are assigned and whatever a project role says", () => {
    expect(can(contractor, "ASK_ASSISTANT")).toBe(false);
    expect(can(contractor, "ASK_ASSISTANT", { projectId: PROJECT, orgId: ORG, assigneeId: "u-ext" })).toBe(false);
    expect(can(escalatedContractor, "ASK_ASSISTANT")).toBe(false);
    expect(can(escalatedContractor, "ASK_ASSISTANT", { projectId: PROJECT, orgId: ORG })).toBe(false);
  });

  it("is listed as a hint for every internal role and never for a contractor", () => {
    for (const role of ["ADMIN", "PROJECT_MANAGER", "DISCIPLINE_LEAD", "ENGINEER"] as const) {
      expect(PERMISSION_MATRIX[role].always).toContain("ASK_ASSISTANT");
    }
    expect(PERMISSION_MATRIX.EXTERNAL.always).not.toContain("ASK_ASSISTANT");
    expect(PERMISSION_MATRIX.EXTERNAL.conditional).not.toContain("ASK_ASSISTANT");
  });
});

describe("a contractor's refusal always reads as not found (THE EXTERNAL RULE)", () => {
  it("assertCan refuses a contractor with the not-found sentence, flagged hidden", () => {
    // The reported case: a contractor uploading to the shared register of a main task on their own
    // project — no assignee of theirs on it, so the rules say no.
    const attempt = () =>
      assertCan(contractor, "UPLOAD_DOCUMENT", { projectId: PROJECT, orgId: ORG, assigneeId: null });
    expect(attempt).toThrow(ForbiddenError);
    try {
      attempt();
    } catch (error) {
      expect((error as ForbiddenError).hidden).toBe(true);
      expect((error as ForbiddenError).message).toBe(HIDDEN_REFUSAL_MESSAGE);
      expect((error as ForbiddenError).message).not.toMatch(/permission/i);
    }
  });

  it("every action a contractor is refused is hidden, on every project, escalated row or not", () => {
    for (const who of [contractor, escalatedContractor]) {
      for (const action of ALL_ACTIONS) {
        for (const ctx of [
          { projectId: PROJECT, orgId: ORG, assigneeId: "someone-else" },
          { projectId: OTHER_PROJECT, orgId: ORG },
          {},
        ] as PermissionContext[]) {
          if (can(who, action, ctx)) continue;
          const error = (() => {
            try {
              assertCan(who, action, ctx);
            } catch (caught) {
              return caught as ForbiddenError;
            }
            return null;
          })();
          expect({ action, hidden: error?.hidden, message: error?.message }).toEqual({
            action,
            hidden: true,
            message: HIDDEN_REFUSAL_MESSAGE,
          });
        }
      }
    }
  });

  it("forbidden() keeps the colleague wording for staff and hides it for a contractor", () => {
    expect(forbidden(engineer, "COMMENT", "You can only edit your own comments.").message).toBe(
      "You can only edit your own comments.",
    );
    expect(forbidden(engineer, "COMMENT").hidden).toBe(false);
    expect(forbidden(contractor, "COMMENT", "You can only edit your own comments.").message).toBe(
      HIDDEN_REFUSAL_MESSAGE,
    );
    expect(forbidden(contractor, "COMMENT").hidden).toBe(true);
  });

  it("a colleague is still told plainly that they lack permission", () => {
    expect(() => assertCan(engineer, "DELETE_PROJECT", { projectId: PROJECT, orgId: ORG })).toThrow(
      "You do not have permission to do that.",
    );
  });
});
