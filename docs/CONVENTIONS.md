# Tielora — conventions (this repo's law)

Every agent and every session working in this repo reads this file first. It overrides the cross-repo
baseline in `Agents/docs/engineering-standards.md` wherever the two differ.

## What this app is

Tielora is a multi-company coordination platform for multidisciplinary engineering work: a project
holds main tasks, each main task is delivered by discipline tasks (Mechanical, Electrical,
Instrumentation, Civil, Process, HSE, Reliability, Inspection — the set depends on the company's
industry template) with required documents, dependencies, comments and a full audit trail.

It began as one company's internal tool. Since the Milestone 1 SaaS conversion it serves many
companies from one database: a company signs itself up at `/signup` (`POST /api/auth/signup`), gets
its disciplines from an industry template and an administrator of its own, and adds everyone else
from the Admin section. Milestone 2 rebranded the whole app to Tielora — there is no other name on
any screen.

## THE TENANT RULE (read this before the golden rule)

> No person, of any role, ever sees or changes anything belonging to another organisation. An ADMIN
> is the administrator of their OWN company only.

Three columns carry the whole thing — `User.orgId`, `Discipline.orgId`, `Project.orgId` — and every
other model reaches its organisation through one of them. In practice:

- `getSessionUser()` and every `ActorContext` carry `orgId`. It always comes from the session, never
  from a request body, a query string or a form.
- **The helpers in `src/lib/db.ts` take `orgId` as their first argument** and filter on it. A listing
  written through them cannot forget the tenant — the compiler asks for it.
- **`assertCan` refuses across organisations before it considers any role.** `PermissionContext`
  makes `orgId` mandatory whenever `projectId` is given, and the `orgId` passed is the TARGET row's,
  read from the row itself. Admins are refused like everyone else.
- Every service loader (`projectInOrg`, `loadMainTask`, `loadDisciplineTask`, `loadDocument`,
  `loadComment`, the comment target resolver) filters by the actor's organisation, so another
  company's row is **not found** rather than forbidden — an outsider never learns an id is real.
- `notify()` takes the actor and filters recipients by their organisation: a fan-out cannot leave it.
- The hourly sweep notifies a task's own assignee or owner, who is always a member of that task's
  project and therefore in the same organisation. Proved in `org-isolation.service.test.ts`.

**Any change touching this area adds or extends a test in
`src/server/__tests__/org-isolation.service.test.ts` in the same change.**

## THE EXTERNAL RULE (the tenant rule, one level in)

> An EXTERNAL contractor sees the discipline tasks assigned to them and the smallest amount of
> parent context needed to understand them — never another person's task, never the team roster,
> never a project they hold no work on. A miss is **not found**, never "forbidden".

- `Role.EXTERNAL` is answered in `can()` **before** every other rule and never falls through to
  them (`canExternal` in `src/lib/permissions.ts`). Their four actions —
  `UPDATE_DISCIPLINE_TASK_STATUS`, `COMPLETE_DISCIPLINE_TASK`, `UPLOAD_DOCUMENT`, `COMMENT` — each
  need `ctx.assigneeId === actor.userId`. `COMMENT` is therefore **tighter** than it is for a
  colleague, who may comment anywhere on a project they belong to.
- **A project role never widens a contractor.** `effectiveRole()` returns `EXTERNAL` whatever the
  `ProjectMember` row says, and `upsertMember`/`createProject` refuse to write any other project
  role for one (or that role for anybody else).
- `VIEW_PROJECT` is only half the answer: `assertCanViewProject()` additionally requires **at least
  one live discipline task assigned to them on that project**, checked before the permission rules
  so the refusal is always "not found".
- **The read side threads two helpers** — `isExternal(actor)` and `externalTaskScope(actor)` in
  `src/server/actor.ts` (plus `activeProjectsForExternal` in `src/lib/db.ts` and
  `projectsVisibleTo(actor)` in `projects.ts`) — through the project list and detail, main-task and
  discipline-task loaders, both Gantt reads, documents (listing, versions and download), search,
  the directory (empty for them), the dashboard, favorites and the comment/activity feeds. The
  project brief and the project- and main-task-level activity feeds are refused outright; the
  personal "your day" brief and My tasks are per-person already and work unchanged.
- **A project-wide fan-out leaves contractors out.** `projectAudience()` (tasks.ts and phases.ts)
  filters `role: { not: "EXTERNAL" }`: an override notification names work a contractor may not see,
  and a notification body is the one door read scoping cannot close. Their own notifications —
  assigned, status changed, sent back for more work — are unaffected. **An announcement's fan-out
  carries the same filter** (`announcementRecipients()` in posts.ts), **and so do comment and
  mention fan-outs** (`notifiableRecipients()` in comments.ts — a contractor hears about a comment
  only on a discipline task assigned to them).
- **They have no noticeboard.** No Messages row in the sidebar, `/messages` answers "not found", and
  every announcement and board read or write in `posts.ts` refuses them not-found-style. **The one
  door is opt-in, one notice at a time**: an announcement whose author ticked `includeExternals`
  appears on their own daily brief as a read-only "Notices" line — title, body, who posted it, when
  — and nothing else about the noticeboard opens up. No board, no reply, no dismissal, no
  Acknowledge button, and they are never counted in anybody's acknowledgement total. See "Contractor
  notices" under the noticeboard below.
- **Access can be given an end date.** `User.accessExpiresAt` is a contractor's last day; blank
  means no expiry, and no other role may carry one. Once it has passed, `getSessionUser()` and the
  login route refuse them **exactly as they refuse a deactivated account** — the same wording, the
  same status, never a word about why — and `getSessionUser()` deletes their `Session` rows as it
  goes, so a browser already open dies with the date. Nothing else changes: the account, its work
  and its audit trail all stay, and extending the date in Admin → Users lets them straight back in.
  "Expired" is derived from the date at read time (`isAccessExpired()` in
  `src/lib/access-expiry.ts`), never stored, and it is admin-screen data only — `UserDTO` carries it
  the way it carries `lastLoginAt`, so the directory and the pickers never do.
- **The sign-off.** With `Project.externalSignoffRequired` on (the default), a contractor's
  completion becomes `AWAITING_REVIEW` with a `SUBMITTED_FOR_REVIEW` audit row and a notification to
  the discipline lead and the project's managers. `confirmDisciplineTaskReview()` runs the **real**
  `completeDisciplineTask()` — required documents, dependencies and the stage gate are all still
  judged — and `rejectDisciplineTaskReview()` returns it to `IN_PROGRESS` with a note of at least 5
  characters. **A contractor can never confirm or reject a review, including their own.** With the
  setting off, their completion behaves exactly like an engineer's, gate included.

**Any change touching this area adds or extends a test in
`src/server/__tests__/external-scoping.service.test.ts` in the same change** (and the tenant half in
`org-isolation.service.test.ts`, which now also probes from a contractor's seat).

## THE GOLDEN RULE (the core guarantee)

> A main task's status and progress are always the truth of its discipline tasks — completion can
> never bypass mandatory subtasks or mandatory documents except by a recorded, authorized override —
> and no document revision or audit entry is ever altered or lost.

In practice:

- `MainTask.status` and `MainTask.progressPct` are **derived and cached only**. They are recalculated
  from the live discipline tasks with `deriveMainTask()` in `src/lib/progress.ts` inside the same
  transaction as any change to a discipline task. Nothing else may write them.
- A discipline task may only be completed when `canCompleteDisciplineTask()` says so — mandatory
  required documents present, dependencies closed.
- The only legal bypass is `statusOverride`, which always records who, why (5 characters minimum) and
  when, writes an `OVERRIDE_APPLIED` activity row, and is limited to ADMIN / PROJECT_MANAGER.
- `DocumentVersion` and `ActivityLog` are **append-only**: insert only, never update, never delete.
  Documents are soft-deleted (`deletedAt`); their versions and audit rows stay. **One exception, and
  it is the workspace ending rather than the rule bending**: when a company's seven-day deletion
  grace period runs out, `src/server/services/workspace-deletion.ts` removes that company's rows
  along with everything else it owns. `mutation-safety.test.ts` allows that one file to DELETE them
  and still forbids UPDATE everywhere, including there — nothing in this app ever rewrites a
  revision or an audit row.
- `OVERDUE` is never stored on a task. It is derived at read time with `isOverdue()`.
- **Dependencies link two discipline tasks under the SAME main task only** (the existing, tested
  server rule in `addDependency`). The September spec's "same project" is deliberately NOT adopted
  this round. `addDependency` takes the main-task lock first, then reads the edges, runs the
  duplicate and loop checks and inserts, all in one transaction — two people adding A→B and B→A at
  once cannot make a loop, and a repeat add is refused in plain words.
- **A contractor is never told the title of another person's task through a dependency.**
  `DisciplineTaskDTO.dependencies` is empty for them, `waitingOnCount` says how many earlier tasks
  are open, the blocker sentence is names-free ("Waiting on 1 earlier task."), the refusal messages
  are names-free too, and `DEPENDENCY_ADDED` / `DEPENDENCY_REMOVED` audit rows (which do name both
  tasks) are written as always but left out of every feed a contractor can read.

**Any change touching this area adds or extends a test in `src/lib/__tests__/progress.test.ts`
(or the service-level equivalent) in the same change.** A guarantee without a test is a hope.

## THE STAGE GATE (the golden rule, one level up)

> A project's phases run in order. A phase is locked while any phase before it still has a main task
> that is not complete, and work under a locked phase cannot be completed — except by a recorded,
> authorized override.

- **Locked is never stored.** It is derived at read time by `phaseLockedFor()` in
  `src/lib/phase-lock.ts` from one grouped query per project (`phaseStatesFor()` in
  `src/server/services/phases.ts`) — the same rule `OVERDUE` follows. There is no `locked` column and
  there must never be one.
- The **first phase is never locked**, an empty earlier phase gates nothing, and a **main task with
  no phase (`phaseId` null) is never gated**. Projects created before phases existed have no phases
  at all, so nothing about them changes.
- A main task counted as complete includes one completed by an authorised `statusOverride`: the
  effective status is the truth everywhere.
- **What a locked phase refuses, server-side in the services**: any discipline-task status
  transition under its main tasks (moving, completing, reopening) and a main-task `statusOverride`.
  **What it still allows**: creating and editing tasks, assigning people, moving work into or out of
  the phase, comments and document uploads. Teams prepare the next stage while the gate is shut.
- The refusal is a precondition, checked **before** any transition is attempted — exactly like
  `canCompleteDisciplineTask()`. `deriveMainTask()` remains the only writer of a main task's status.
- The only way through is `overridePhaseLock()`: ADMIN / PROJECT_MANAGER, a reason of at least 5
  characters, who / why / when written on the phase and a `PHASE_OVERRIDE_APPLIED` activity row in
  the same transaction. An overridden phase stays open permanently. It also **notifies the whole
  project** afterwards, exactly as `overrideMainTaskStatus` does — an `OVERRIDE_APPLIED`
  notification, sent after the transaction commits, so opening a gate is never a quiet act.
- Default phases come from the company's industry template (`PHASE_TEMPLATES` in
  `src/server/industry-templates.ts`) and are created inside `createProject`'s own transaction.

**Any change touching this area adds or extends a test in `src/lib/__tests__/phase-lock.test.ts` and
`src/server/__tests__/phases.service.test.ts` in the same change.**

## House rules

1. **Every mutation follows the same chain**, in this order:
   `zod parse` → `getSessionUser()` → `assertCan(actor, action, ctx)` → rate limit → service in
   `src/server/services` → **ActivityLog append inside the same transaction** → return a typed
   `ActionResult<T>`.
2. **Listings always go through the soft-delete helpers in `src/lib/db.ts`**
   (`activeProjects`, `activeProjectsForUser`, `activeMainTasks`, `activeDisciplineTasks`,
   `activeDocuments`, `activeComments`). Never call `prisma.<model>.findMany` directly for a listing.
3. **Scope every read to the signed-in person.** Non-admins only ever see projects they are a member
   of. `VIEW_PROJECT` is checked server-side, not in the UI.
4. **DTO and input type names come from `src/lib/zod-schemas.ts` only.** Never redefine a shape
   locally, never rename one. If a field is missing, extend the schema there.
5. **No `console.log` anywhere** — use `src/lib/logger.ts`. ESLint enforces this (`no-console`).
   Never log a password, token, cookie or secret; the logger redacts them, but do not rely on it.
6. **Plain-English user-facing text.** Sentence case, no jargon, no stack traces. Dates as
   "30 Sep 2026" via `Intl` — the app carries no date library. The app is English-only; there is no
   i18n dictionary, so strings live in the components.
7. **Brand tokens from `src/app/globals.css` only** (`--brand-primary`, `--brand-ink`,
   `--brand-mid`, `--brand-accent`, `--brand-text`, `--brand-gray`, `--brand-stone`). No new hex
   values anywhere.
8. **Server components for reads by default**; client components only where there is real
   interaction (forms, drag, popovers). TanStack Query lives in `src/app/(app)/providers.tsx`.
9. **Uploads:** always `validateUpload()` then `storeFile()` from `src/lib/upload.ts` — magic-number
   checked, 25 MB cap, random filename under `DATA_DIR`. Never trust the browser's content type.
   **What may tick off a MANDATORY required document is narrower than what may be uploaded**: plain
   text and CSV (accepted by extension only, no signature to check) can be attached as ordinary
   documents but never satisfy a mandatory item, nor be filed as a new revision of a document that
   does. `assertFileSuitsRequirement()` in `documents.ts` refuses it before `storeFile()` (the upload
   route and the Microsoft attach both call it) and `uploadDocumentVersion()` refuses it again as the
   backstop. The rule lives in `src/lib/upload-rules.ts`, which also holds the one honest
   "what we accept" sentence every upload box shows. A per-requirement "expected file type" would
   need a schema amendment and is not built.
10. **Rate limiting:** `src/lib/rate-limit.ts` on every auth route, every mutation and every upload —
    `byIp` for anonymous, `byUser` for signed-in. Deny with HTTP 429, a plain-English message and a
    `Retry-After` header. Limits are per-process until a Redis store is added behind
    `RateLimitStore`.
11. **Secrets in env only.** `SESSION_SECRET` must be 32+ characters; the app refuses to boot in
    production without it. New integrations stay dormant until their env var is set and are reported
    in `/api/health`.
    - **Chat integrations are the one thing configured per company rather than per deployment**: a
      Slack or Teams webhook address is pasted by that company's administrator in Admin →
      Integrations and stored on `OrgIntegration`. The rule is unchanged in spirit — nothing is
      switched on until somebody configures it, and `/api/health` reports it: `"integrations":
      {"slack": 0, "teams": 0}` while nobody has one enabled. `APP_BASE_URL` (optional, not a
      secret) only decides whether the link inside a chat message is clickable.
    - **A webhook address is a bearer secret.** It is written once and never read back: no API
      returns it, no `ActivityLog` row records it, no log line contains it (a failure is logged with
      the kind and the organisation id only), and the admin screen only ever sees scheme + host.
      Changing one means pasting it again. Only https, and only the per-kind host allowlist in
      `webhookUrlProblem()` — checked when it is saved **and again at delivery time**, which is the
      SSRF guard.
    - **Microsoft 365 file attachments are the other shape: per deployment AND per company.** The
      Azure app registration is the owner's, in env (`MS_GRAPH_CLIENT_ID`, `MS_GRAPH_CLIENT_SECRET`,
      optional `MS_GRAPH_REDIRECT_PATH`, and `APP_BASE_URL` for the callback address); each company's
      administrator then connects their own Microsoft tenant in Admin → Integrations. Unset env means
      **invisible**: no card, no upload tab, and every `/api/integrations/microsoft/...` route answers
      a plain "not set up" — **with one deliberate exception**. `/api/integrations/microsoft/status`
      is asked by every upload dialog in the app, so being switched off is an ordinary answer there
      rather than a failure: it returns **200 `{ configured: false }`**, and the dialog hides the tab
      on that flag. It used to answer 404, which hid the tab just as well but planted a red error in
      every visitor's browser console on a perfectly healthy page. **Invisible still means invisible**
      — nothing about what a person sees changed. `/api/health` reports
      `"microsoft": {"status": "dormant" | "configured", "connectedOrgs": n, "signInOrgs": n}`.
    - **Sign in with Microsoft is the same shape: per deployment AND per company.** It uses the
      very same `MS_GRAPH_*` registration as the file attachments (plus `APP_BASE_URL`, which the
      sign-in callback address is built from) — there is no second Azure app and no second secret.
      Unset means **invisible**: no button, the login page **byte-for-byte what it always was** (a
      `?microsoft=…` in the address is ignored), no sign-in part on the Microsoft 365 card, and
      `/api/auth/microsoft`, `/callback` and `/enable` all answer a plain "not set up" and
      redirect nowhere. Once set, **nothing changes for any company until its own administrator
      switches it on** from Admin → Integrations, with their own Microsoft sign-in. `/api/health`
      reports how many companies have: `signInOrgs`, a count and nothing else. See "Sign in with
      Microsoft" below.
    - **Email is per deployment and nothing else**: `RESEND_API_KEY` (a real secret) and
      `EMAIL_FROM`, plus `APP_BASE_URL`, which email needs the way Microsoft needs it. It carries
      the account links (invitations, password resets, verification) **and, opt-in person by
      person, alert and daily brief emails** — each person chooses those on Your account, and the
      company's administrator has no switch for them at all. Unset still means **no email is ever
      sent and nothing else changes**: no Email card, no invite toggle, and `/api/health` reports
      `"email": "dormant"` exactly as before. See "Email (account links, alerts and briefs)"
      below.
    - **Payments are per deployment and nothing else**: `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`
      and `PADDLE_PRICE_ID_PRO` (the first two are real secrets), plus `APP_BASE_URL`, which
      checkout needs the way email needs it, and the optional `PADDLE_ENV`. With any of the four
      unset there are **no buttons at all** on Admin → Billing, both billing actions refuse in plain
      English, `/api/billing/webhook` answers "not set up", and `/api/health` reports
      `"billing": "dormant"`. Plans and limits carry on working exactly as they do today. Pro is a
      single flat price; the deployment holds one price id. See "Billing provider" below.
    - **The Teams app is per deployment and nothing else**: `TEAMS_APP_ID` (a GUID, not a secret),
      plus `APP_BASE_URL` (https) and the same `MS_GRAPH_*` registration; optional
      `TEAMS_SSO_AUDIENCE`. Any of the first three missing means **dormant**: no admin card,
      `/api/teams/manifest` and `/teams/tab` answer "not found", the two session routes answer 503
      "not set up", `?via=teams` is "not set up", and nothing else looks or behaves differently.
      `/api/health` reports `"teams_app": "dormant" | "configured"`. See "Teams app" below.
    - **Ask Tielora and AI-written briefs are per deployment AND per company, and off until an
      administrator switches them on.** `ANTHROPIC_API_KEY` (a real secret) is the deployment's half;
      unset means **dormant**: no Ask Tielora button, no dashboard card, no panel, no AI card on
      Admin → Integrations, no AI meter on Admin → Billing, no summary in any brief, `POST
      /api/ai/ask` answers "Ask Tielora is not set up.", and `/api/health` reports `"ai":
      "dormant"`. Every page is byte-for-byte what it was. Once the key is set, **nothing changes
      for any company until its own administrator switches on** Ask Tielora and/or AI-written
      briefs (two columns on `Organization`, both off for every company). **A contractor never sees
      any of it.** See "Ask Tielora and AI briefs" below.
    - **Delivery is best-effort and per-process**, the same accepted limitation rate limiting
      carries: one attempt, one retry on 429 respecting `Retry-After` (capped at ten seconds), then
      the message is dropped with a logged line. There is no queue table. In-app Notifications
      remain the source of truth. **Email follows exactly the same road** — alert emails included,
      which are copies of in-app rows exactly as chat messages are.
12. **Privacy:** if a change starts storing a new piece of personal data, the privacy page (`/privacy`,
    alongside `/terms`) is part of the same change (see the engineering standards, section 6). Both
    pages are a template pending a real legal review before launch — see `docs/GO-LIVE.md` gate 1.

## Migration pattern

- Prisma with the `pg` driver adapter. Schema: `prisma/schema.prisma`; CLI config: `prisma.config.ts`
  (the datasource URL lives there and in `.env`, never in the schema — Prisma 7 requirement).
- Create migrations with `npx prisma migrate dev --name <short_name>`; apply with
  `npx prisma migrate deploy`. Raw-SQL migrations (like the trigram search indexes) are hand-written
  inside a `--create-only` migration folder. Never `prisma db push` in this repo.
- **The schema is FROZEN after Milestone 1.** Milestones 2–5 must not add, remove or alter a model,
  field, enum value or index. If something is genuinely missing, stop and ask the main session.
- Main-session-approved amendments so far:
  - `20260820180500_dependency_successor_index` (`@@index([successorId])` on TaskDependency —
    completion gating queries that direction).
  - `20260821070011_notification_sweep_lookup_index` (`@@index([type, linkUrl])` on Notification —
    the hourly sweep's "have I already sent this?" check filtered on those two columns with no
    index, i.e. a full scan of the fastest-growing table every hour).
  - `20260830090000_organizations_multi_tenant` (the SaaS conversion — the approved Milestone 1
    amendment. New `Organization` model (name, unique `slug`, `industryTemplate`); a required
    `orgId` with a cascading relation on `User`, `Discipline` and `Project`. Two constraints were
    **converted** from global to per-organisation — `Discipline.code` and `Project.code`
    (`@@unique([orgId, code])`) — so two companies may both run a "CIVIL" discipline or a "PH-1"
    project. `@@unique([orgId, name])` on Discipline is **brand new**: a discipline name was never
    unique before, and it now stops one company holding two disciplines both called "Civil".
    `User.email` stays globally unique on purpose: one address signs in to one company, so the
    sign-in form never has to ask which. `ActivityLog.projectId` was already nullable, which is what
    lets the organisation-level `ORG_CREATED` row exist. The generated diff's five trigram
    `DropIndex` lines were deleted by hand; the two that remain — `Discipline_code_key`,
    `Project_code_key` — are deliberate, being exactly the global uniqueness that became
    per-organisation. **On a populated install** the migration adds each `orgId` nullable, moves
    everything already there into one "Legacy workspace" organisation, then makes the columns
    required; an empty database creates no such organisation. The step that can still fail there is
    the new `@@unique([orgId, name])`: two disciplines sharing a name (or a code, or two projects
    sharing a code) were legal before and clash once they sit in the same legacy company, so those
    duplicates have to be cleaned up by hand before the migration will apply.)
  - `20260825075156_favorites_and_personal_tasks` (two new models for the sidebar: `Favorite` —
    a person's starred project / main task / discipline task, cascading from all four owners, with
    a hand-written `favorite_one_target` CHECK constraint so exactly one target column is ever set;
    and `PersonalTask` — a person's private to-do list. Both are personal preference data, owned by
    one person and read by nobody else. Additive only: no existing model, field, enum value or index
    was changed. The generated migration's five trigram `DropIndex` lines were deleted by hand.)
  - `20260831000716_project_phases_stage_gates` (the stage gates. New `ProjectPhase` model — a
    project's phases in `sortOrder`, cascading from `Project`, with the same three override columns a
    main task carries (`overriddenById`, `overrideReason`, `overriddenAt`), `@@unique([projectId,
    name])` and `@@index([projectId, sortOrder])`; plus one nullable `MainTask.phaseId` with an
    `onDelete: Restrict` relation. Restrict, not SetNull, on purpose: a phase may only be deleted
    once nothing references it, and the service says so in plain English before the database has to.
    **Locked is never a column** — it is derived at read time in `src/lib/phase-lock.ts`, exactly as
    `OVERDUE` is. Additive only: no existing model, field, enum value or index was changed, and on a
    populated install every existing main task simply stays unphased and ungated. The generated
    migration's five trigram `DropIndex` lines were deleted by hand.)

  - `20260831004624_org_integrations` (chat notifications. One new model, `OrgIntegration` — a
    company's Slack or Teams webhook: `orgId` (cascading), `kind`, `webhookUrl`, `enabled`,
    `eventToggles` (Json), a nullable `createdById` (`onDelete: SetNull`, the same shape a phase's
    override columns use) and `@@unique([orgId, kind])`, so one channel per kind per company.
    **`kind` is a plain string column, not a Prisma enum, deliberately**: it is validated by
    `IntegrationKindSchema` in zod, so a third chat tool later needs no migration. Additive only:
    no existing model, field, enum value or index was changed, and a company with no row here has no
    integration at all — dormant by default, and the seed deliberately does not create one. The
    generated migration's five trigram `DropIndex` lines were deleted by hand.)

  - `20260831032424_org_integration_daily_brief` (the daily brief digest. ONE nullable column,
    `OrgIntegration.dailyBriefSentAt` — when the digest last ran for that channel. It is a fact
    about delivery, not a derived state, and it is the only thing that keeps the digest to once a
    day while the sweep itself runs every hour; without it the hourly sweep would have no way of
    knowing it had already sent today's. Additive only: no existing model, field, enum value or
    index was changed, and null (which is what every existing row means) simply reads as "never
    sent". Nothing else about the digest is stored — every number in it is computed at send time.
    The generated migration's five trigram `DropIndex` lines were deleted by hand, and `pg_indexes`
    was checked on both databases afterwards.)

  - `20260831012133_microsoft_connection` (Microsoft 365 file attachments. One new model,
    `MicrosoftConnection` — a company's link to its own OneDrive / SharePoint: `orgId` **unique**
    (one Microsoft tenant per company, cascading), `tenantId`, a nullable `tenantDomain` shown on the
    admin card, a nullable `connectedById` (`onDelete: SetNull`, the same shape `OrgIntegration`
    uses), `connectedAt`, `refreshTokenEnc`, `accessTokenEnc`, `accessTokenExpiresAt` and a nullable
    `staleAt`. **The two token columns hold AES-256-GCM ciphertext under a key derived from
    `SESSION_SECRET` with HKDF** (`src/lib/secret-box.ts`) — never plaintext, never returned by a
    read, never in an audit row or a log line. `staleAt` records that Microsoft has stopped accepting
    the saved token, so the screens can ask for a reconnection instead of failing quietly; it is a
    fact, not a derived state, which is why it is stored. **Nothing about a file is stored here**: an
    attached file becomes an ordinary `DocumentVersion` through the existing
    `validateUpload` → `storeFile` path, so the append-only guarantee is untouched. Additive only:
    no existing model, field, enum value or index was changed, and a company with no row here has no
    connection at all. The generated migration's five trigram `DropIndex` lines were deleted by
    hand.)

  - `20260831073453_external_access_and_posts` (limited external access, plus the noticeboard's
    schema so the two builds share one migration). **Additive only** — nothing is dropped, renamed
    or made stricter, so it is safe on a populated database. `Role` gains `EXTERNAL` and
    `NotificationType` gains `ANNOUNCEMENT` (two `ALTER TYPE ... ADD VALUE` statements, safe inside
    the migration's transaction because neither new value is *used* in the same migration);
    `User.companyName` is nullable (a contractor's employer, shown as the badge beside their name —
    the privacy page was updated in the same change); `Project.externalSignoffRequired` defaults to
    **true**, the safe direction, so every existing project asks for a sign-off from day one; and
    `Organization.broadcastPolicy` defaults to `"ADMIN_PM"`. Two new models: `Post` (the
    noticeboard — `kind` is a **plain string validated by zod** (`PostKindSchema`), not a Prisma
    enum, the same choice `OrgIntegration.kind` made; cascading from `Organization`, `Project` and
    `Discipline`, a one-level self-relation for replies cascading from the parent post, an author
    relation that is **Restrict** exactly as a `Comment`'s is because nobody is ever hard-deleted,
    and indexes on `[orgId, kind, createdAt desc]`, `[orgId, disciplineId]`, `[orgId, projectId]`
    and `parentId`) and `PostDismissal` (`@@unique([postId, userId])`, cascading from both the post
    and the person). The generated migration's five trigram `DropIndex` lines were deleted by hand,
    and `pg_indexes` was checked on both databases afterwards.)

  - `20260831135208_external_access_expiry` (contractor access expiry. ONE nullable column,
    `User.accessExpiresAt` — the day an EXTERNAL contractor's access ends. Additive only: no
    existing model, field, enum value or index was changed, and null (which is what every existing
    account means) reads as "no expiry", so nobody who can sign in today loses access when it is
    applied. Only a contractor ever carries a date — `createUser`/`updateUser` clear it for every
    other role, and zod refuses one sent with an internal role — and **"expired" itself is never
    stored**: it is derived from the date at read time by `isAccessExpired()` in
    `src/lib/access-expiry.ts`, with the same one-day grace `isOverdue()` gives a deadline, so
    somebody whose access ends 30 Sep is still let in on 30 Sep. The generated migration's five
    trigram `DropIndex` lines were deleted by hand, and `pg_indexes` was checked on both databases
    afterwards.)

  - `20260831152239_email_tokens_and_verification` (transactional email. One new model, `EmailToken`
    — a single-use link sent to somebody by email: `userId` (cascading), `purpose`, a unique
    `tokenHash`, `expiresAt`, a nullable `usedAt`, `createdAt` and `@@index([userId, purpose])`;
    plus ONE nullable column, `User.emailVerifiedAt`. **Only the SHA-256 hash of the token is ever
    stored** — exactly what `Session.tokenHash` already does. The raw token leaves the server once,
    inside the email, and is never stored, never returned by a read, never written to an audit row
    and never logged, so a copy of the database hands nobody a working link. Plain SHA-256 rather
    than the HMAC a session uses, deliberately: an emergency `SESSION_SECRET` rotation should sign
    everyone out (which is the point) without also killing every invitation in flight, and 32 random
    bytes is what stops the token being guessed either way. **`purpose` is a plain string validated
    by zod** (`EmailPurposeSchema` — "INVITE", "RESET", "VERIFY"), not a Prisma enum, the same choice
    `OrgIntegration.kind` and `Post.kind` made, so a fourth kind of link needs no migration.
    **Cascade from `User` is deliberate**: these rows are worthless without the account they belong
    to and carry no audit value of their own — the `ActivityLog` row about the email is the record,
    and it stays. Additive only: no existing model, field, enum value or index was changed, and
    `emailVerifiedAt` null (which is what every existing account means) simply reads as "never
    verified", which restricts nobody — the app nudges, it never locks. The generated migration's
    five trigram `DropIndex` lines were deleted by hand, and `pg_indexes` was checked on both
    databases afterwards.)

  - `20260831164409_posts_ack_attachments_externals` (the noticeboard's second round — **one
    migration for the whole phase**, the same way `external_access_and_posts` carried two builds at
    once). **Additive only**: nothing is dropped, renamed or made stricter, every new column has a
    default that means exactly what an existing post already was, and the new table starts empty, so
    it is safe on a populated database and no existing announcement changes in any way. Three
    nullable-or-defaulted columns on `Post` — `requiresAck` (default false: this announcement asks
    its audience to confirm they have read it), `includeExternals` (default false: this announcement
    also reaches contractors) and `documentId` (a board post pointing at one document that already
    exists, `onDelete: Restrict`). **Restrict, and it never bites**: documents in this app are
    soft-deleted (`deletedAt`) and never hard-deleted, so the row a post points at is always still
    there, and the chip is resolved through the reader's own visibility rather than the foreign key.
    One new model, `PostAck` — `postId` (Cascade), `userId` (Cascade), `createdAt`,
    `@@unique([postId, userId])` and `@@index([userId])`: **the exact shape `PostDismissal` has**,
    deliberately, because it is the same kind of row about the opposite kind of act (see "The
    noticeboard" below for why one is audited and the other is not). The generated migration's five
    trigram `DropIndex` lines were deleted by hand, and `pg_indexes` was checked on both databases
    afterwards.)

  - `20260831191909_workspace_deletion_grace` (workspace deletion, with its seven-day grace period.
    TWO nullable columns on `Organization` — `deleteRequestedAt` (when an administrator asked for
    the whole workspace to be deleted) and `deleteRequestedById`, a relation to `User` with
    `onDelete: SetNull`, **the same shape `OrgIntegration.createdById` uses**, so the request
    outlives the account that made it. Additive only: no existing model, field, enum value or index
    was changed, and null on both — which is what every existing workspace means — reads as "nobody
    has asked", so nothing changes for anybody when it is applied. **The deadline itself is never a
    column**: it is `deleteRequestedAt` plus the grace period, derived at read time exactly as
    OVERDUE and a locked phase are, so changing the grace period is a constant and never a
    migration. The generated migration's five trigram `DropIndex` lines were deleted by hand, and
    `pg_indexes` was checked on both databases afterwards — five rows each.)

  - `20260831204831_organization_plan_billing` (plans, limits and the payment provider's landing
    place — **ONE migration for the whole phase**, the same way `external_access_and_posts` and
    `posts_ack_attachments_externals` each carried two builds at once, so the provider half needs no
    second migration. **Additive only**: nothing is dropped, renamed or made stricter, every new
    column has a default or is nullable, and the new table starts empty, so it is safe on a
    populated database and no existing company changes in any way. THREE columns on `Organization`
    — `plan` (default `"FREE"`, which is what every existing company means; **a plain string
    validated by zod**, not a Prisma enum, the same choice `broadcastPolicy`, `OrgIntegration.kind`
    and `Post.kind` made, so a third plan needs no migration, and `planOf()` in
    `src/lib/plan-limits.ts` reads an unrecognised value as FREE — the safe direction, the same
    defensiveness `broadcastPolicyOf()` carries) and the nullable `billingCustomerId` /
    `billingSubscriptionId`, which are the company's identifiers at the payment provider and
    **never a key, a token or anything about a card** — no payment credential is stored anywhere in
    this app. One new model, `BillingEvent` — one webhook the provider has sent us: `provider`,
    `eventId`, `eventType`, a nullable `orgId` (`onDelete: SetNull`, **the same shape
    `OrgIntegration.createdById` and `Organization.deleteRequestedById` use**, so the delivery
    history outlives the company it was about), `processedAt`, and `@@unique([provider, eventId])`,
    which **is** the replay rule: a provider retries a webhook until it is acknowledged, so an
    event already recorded is recognised and ignored rather than upgrading or downgrading a company
    twice. **No limit and no usage figure is stored anywhere**: the three limits live in one file
    and every count is worked out at read time, exactly as OVERDUE and a locked phase are. The
    generated migration's five trigram `DropIndex` lines were deleted by hand, and `pg_indexes` was
    checked on both databases afterwards — five rows each.)

  - `20260831214639_billing_event_occurred_at` (putting out-of-order webhooks back in order. ONE
    nullable column, `BillingEvent.occurredAt` — **the provider's own `occurred_at`, which is not
    the same fact as `processedAt`**: one is when it happened, the other is when it reached us, and
    only the first can be compared with another event's without misfiring on two changes made
    seconds apart (see "Billing provider" below). Plus `@@index([orgId, occurredAt])`, which is the
    lookup every webhook now makes. Additive only: no existing model, field, enum value or index
    was changed, and null — which is what every row written before it means, and what an event
    whose payload carries no timestamp means — reads as "we cannot tell", which reorders nothing.
    The generated migration's five trigram `DropIndex` lines were deleted by hand, and `pg_indexes`
    was checked on both databases afterwards — five rows each.)

  - `20260901054713_two_factor_authentication` (two-factor sign-in. THREE nullable columns on `User`
    — `totpSecretEnc` (the authenticator secret, **AES-256-GCM ciphertext under a key derived from
    `SESSION_SECRET` with HKDF**, `src/lib/secret-box.ts`, purpose `"twofactor.totp-secret"`, exactly
    the shape the Microsoft tokens take — never plaintext, never returned, never audited, never
    logged), `totpEnabledAt` (when it was CONFIRMED with a working code; a secret with no date beside
    it is a half-finished enrolment and gates nothing) and `totpLastUsedStep` (the 30-second step of
    the last code accepted — the replay guard, since the same six digits are valid for a good ninety
    seconds). Plus one new model, `TwoFactorRecoveryCode` — `userId` (Cascade, **the same reasoning
    `EmailToken` carries**: worthless without the account, and the `ActivityLog` row is the record),
    a unique `codeHash` holding the SHA-256 hex and nothing else, a nullable `usedAt` that makes each
    code single-use through a conditional update, `createdAt` and `@@index([userId])`. Additive only:
    no existing model, field, enum value or index was changed, and null on all three columns — which
    is what every existing account means — reads as "two-factor was never set up", so nobody's
    sign-in changes when it is applied. **Nothing derived is stored**: "how many recovery codes are
    left" is counted at read time, exactly as OVERDUE and a locked phase are. The generated
    migration's five trigram `DropIndex` lines were deleted by hand, and `pg_indexes` was checked on
    both databases afterwards — five rows each.)

  - `20260930104003_microsoft_sign_in` (Sign in with Microsoft. TWO nullable columns on `User` —
    `microsoftOid` and `microsoftTenantId`, the object id and tenant id of the Microsoft identity
    linked at somebody's first Microsoft sign-in — with `@@unique([microsoftTenantId,
    microsoftOid])`, so one Microsoft identity maps to at most one account; plus ONE nullable column
    on `Organization`, `entraTenantId`, **unique across the whole product**, so one Microsoft tenant
    belongs to exactly one company and the callback can turn a token's own `tid` into one company
    before it looks anybody up. **The composite unique allows any number of never-linked accounts**:
    Postgres treats NULLs as distinct, so every row with both columns null sits beside the others
    without colliding. They are identifiers, not secrets — but a PERSON's `microsoftOid` /
    `microsoftTenantId` are never written to an audit row or a log line all the same. The
    company's `entraTenantId` is company configuration, not a person's identifier: it is recorded
    once, with the domain, in the `MICROSOFT_SIGNIN_ENABLED` row (the admin card reads the domain
    back from it) and travels in the workspace export's organisation file. Additive only: nothing is dropped, renamed or made stricter,
    and null on all three — which is what every existing account and company means — reads as
    "Microsoft sign-in is switched off / never used", so nobody's sign-in changes when it is
    applied. Step 2c (the Teams app) reuses exactly these columns and needs no migration of its
    own for identity. The generated migration's five trigram `DropIndex` lines were deleted by hand
    (the diff was produced with `prisma migrate diff`, because `migrate dev --create-only` refuses a
    non-interactive shell), and `pg_indexes` was checked on both databases afterwards — five rows
    each.)

  - `20260930104144_email_preferences` (alert and daily brief emails. FOUR columns on `User`, and
    nothing else: three `Boolean @default(false)` choices — `emailAlerts`, `emailDailyBrief`,
    `emailWeeklyBrief` — and ONE nullable `dailyBriefEmailedAt`, when that person's daily brief
    email was last attempted. **Additive only**: nothing is dropped, renamed or made stricter, and
    false / null — which is what every existing account means once it is applied — is exactly
    today's behaviour: no alert email, no brief email, "never sent". **The migration switches
    nobody on, and that is deliberate.** Existing people never agreed to any email of this kind, so
    the column default is false; a NEW account gets `emailAlerts: true` from **the code that
    creates it** (`createUser` in both modes, contractors included, and `signUpOrganization()` for a
    company's first administrator) — never from the column default, so no future migration or
    backfill can quietly start emailing people. Both briefs stay opt-in for everybody.
    `emailWeeklyBrief` is stored here so the weekly brief build needs no migration for the choice
    itself; nothing sends anything on the strength of it yet. **The "already
    sent today" date is per person, not per company, and on purpose**: the daily brief run has a
    30-second budget, and a per-company date cannot survive that budget stopping halfway through a
    large company — either the rest are never sent that day or the first half are sent twice. A
    per-person date resumes exactly where the run stopped. It is a fact about delivery rather than
    a derived state, the same reasoning `OrgIntegration.dailyBriefSentAt` carries for the chat
    digest. No email content, subject or copy of any email is stored anywhere. The generated
    migration's five trigram `DropIndex` lines were deleted by hand, and `pg_indexes` was checked on
    both databases afterwards — five rows each.)

  - `20260930230228_weekly_brief` (the weekly brief. TWO nullable columns and nothing else:
    `OrgIntegration.weeklyBriefSentAt` — when a chat channel's weekly brief was last dealt with — and
    `User.weeklyBriefEmailedAt` — when that person's weekly brief email was last attempted. **Per
    person for the email, on purpose**, for the reason the `email_preferences` amendment gives for
    the daily one: a company-level date cannot survive the 30-second budget stopping halfway
    through a large company. Both are facts about delivery, not derived state. **Additive only**:
    nothing dropped, renamed or made stricter, and null — what every existing row means — reads as
    "never sent". The eighth toggle (`weeklyBrief`) needs no migration (`eventToggles` is Json). No brief content
    is stored anywhere. The generated migration's five trigram `DropIndex` lines were deleted by
    hand, and `pg_indexes` was checked on both databases afterwards — five rows each.)

  - `20261001120552_ai_usage` (Ask Tielora and the monthly AI cap. ONE new model, `AiUsage` — `orgId`
    cascading from `Organization`, `month` as text `YYYY-MM` (UTC), `inputTokens`, `outputTokens`,
    `requests`, `updatedAt`, and `@@unique([orgId, month])`, so there is one row per company per
    month — and TWO defaulted Boolean columns on `Organization`: `aiAssistant` and `aiBriefs`, both
    `false`, so nothing changes for any existing company when it is applied. **Additive only**:
    nothing dropped, renamed or made stricter, safe on a populated database. `AiUsage` is the one
    place this app stores a usage figure, for the reason "Plans and limits" gives: tokens spent at an
    outside provider cannot be recovered from any other row. **No question text, no answer and no
    person is stored in it.** The generated migration's five trigram `DropIndex` lines were deleted
    by hand, and `pg_indexes` was checked on both databases afterwards — five rows each.)

- **Careful with `prisma migrate dev`:** the trigram search indexes are hand-written raw SQL that the
  Prisma schema does not know about, so the generated migration will try to DROP them. Delete those
  `DropIndex` lines from the generated `migration.sql` before it goes anywhere near a real database.

## Route and DTO contract (Milestones 2–5)

Every route returns `{ ok: true, data }` or `{ ok: false, error, fieldErrors? }` — the `ActionResult`
shape. All types below come from `src/lib/zod-schemas.ts`.

| Route | Method | Input | Output |
|---|---|---|---|
| `/api/projects` | GET | — | `ProjectListItemDTO[]` |
| `/api/projects/[id]` | GET | — | `ProjectDTO` (`counts` carries `lateMain` and `lateDiscipline` — the shared "late" figure from `lateCountsByProject()`, narrowed to their own work for a contractor — which the header's "N late" badge adds up and names in its hover text) |
| `/api/projects/[id]/main-tasks` | GET | query: `status`, `disciplineId`, `assigneeId`, `priority`, `q` | `MainTaskListItemDTO[]` |
| `/api/projects/[id]/phases` | GET | — | `PhaseDTO[]` (gate order; `locked` and `lockedByPhaseName` derived at read time, never stored) |
| `/api/projects/[id]/brief` | GET | — | `ProjectBriefDTO` ("Where we stand" — progress now against seven days ago, current blockers, and the open work of the earliest phase with any; every member of the project may read it. Each blocked task carries its own `assigneeName` and `blockedBy` — the blocking tasks with who holds each — so the Brief tab and the status report say the same thing) |
| `/api/projects/[id]/gantt` | GET | — | `GanttDTO` (each main task carries its `phaseId`, so the project timeline can band the rows) |
| `/api/projects/[id]/report` | GET | `?format=pdf` or `pptx` | the one-click **status report** as a file (PDF or PowerPoint), streamed as an attachment — see "Status report" below. Every internal member who may read the Brief; a contractor, another company's project and a project the person is not on are all **404 "not found"** (never 403), answered for a contractor before any data is read. Missing/unknown `format` is a plain 400; 10 a minute per person, then 429 with `Retry-After`; `Cache-Control: private, no-store`. Writes one `REPORT_EXPORTED` audit row per successful export |
| `/api/tasks/[id]` | GET | — | `MainTaskDTO` |
| `/api/tasks/[id]/gantt` | GET | — | `GanttDTO` |
| `/api/tasks/[id]/documents` | GET | — | `DocumentDTO[]` |
| `/api/tasks/[id]/activity` | GET | — | `ActivityItemDTO[]` (newest first; includes its discipline tasks' rows) |
| `/api/tasks/[id]/comments` | GET | — | `CommentDTO[]` (oldest first, each with an added `isDeleted` tombstone flag) |
| `/api/discipline-tasks/[id]` | GET | — | `DisciplineTaskDTO` |
| `/api/discipline-tasks/[id]/comments` | GET | — | `CommentDTO[]` (oldest first, each with an added `isDeleted` tombstone flag) |
| `/api/discipline-tasks/[id]/activity` | GET | — | `ActivityItemDTO[]` (newest first) |
| `/api/projects/[id]/activity` | GET | — | `ActivityItemDTO[]` (newest first, 100 max) |
| `/api/discipline-tasks/[id]/documents` | GET | — | `DocumentDTO[]` |
| `/api/projects/[id]/documents` | GET | — | `DocumentDTO[]` (live documents, 200 newest first) |
| `/api/documents/[id]/versions` | GET | — | `DocumentVersionDTO[]` (every revision, newest first) |
| `/api/disciplines` | GET | — | `DisciplineDTO[]` (the catalogue, any signed-in person) |
| `/api/users` | GET | query: `q` (optional name or email fragment) | `UserDTO[]` (active people, 50 max) |
| `/api/notifications` | GET | — | `NotificationDTO[]` (the signed-in person's own, newest first, 100 max, read and unread together) |
| `/api/notifications/unread-count` | GET | — | `{ unread: number }` (the bell's badge — its own tiny route so the topbar can poll it every 60 seconds without pulling the list) |
| `/api/search?q=` | GET | `q` | `SearchResultsDTO` |
| `/api/dashboard` | GET | — | `DashboardDTO` (adds `awaitingMySignoff` — the contractor work THIS person may sign off, empty for everybody who reviews nothing and always empty for a contractor) |
| `/api/uploads` | POST | multipart: `file`, `projectId`, `mainTaskId?` \| `disciplineTaskId?`, `documentId?`, `requiredDocumentId?`, `title?`, `category?`, `note?` (validated by `UploadMeta`) | `DocumentVersionDTO` — refused with the plan's plain-English storage message when the company's stored bytes plus this file would go past its cap. The Microsoft attach route is refused the same way, in the same place |
| `/api/documents/versions/[versionId]/download` | GET | — | file stream |
| `/api/auth/signup` | POST | `SignupInput` (plus an optional `inviteCode`) | `SignupResultDTO` + session cookie (public; `byIp` limited to 5 an hour). **Gated by the deployment's sign-up mode** (`src/lib/signup-mode.ts` — the owner's switch until the paywall is live): in production it is **closed** with nothing set (403 "Sign-up is closed for now."), **invite-only** while `SIGNUP_INVITE_CODES` holds a code — a missing or wrong `inviteCode` is 403 "Sign-up is by invitation. Enter a valid invite code.", named on the field, compared in constant time, and counted `byIp` failures-only at 10 per 15 minutes — and **open** only with `SIGNUPS_OPEN=true`. Development and test stay open unless codes are set. The code is never stored, audited or logged, and `signUpOrganization()` never sees it. Invitations to join an EXISTING company (`createUser` with `mode: "INVITE"`) are a different door and unchanged |
| `/api/auth/login` | POST | `LoginInput` | session cookie — **unless that account has two-factor on**, in which case `TwoFactorChallengeDTO` (`status: "TWO_FACTOR_REQUIRED"`, a five-minute `pendingToken`, `expiresAt`) and **no session, no cookie, no `LOGIN` audit row and no `lastLoginAt`**. An account without it behaves byte for byte as it always has. The `LOGIN` audit row it writes now carries `method: "password"` beside `reportedIp` and `twoFactor`, so the trail says which door every sign-in came through |
| `/api/auth/two-factor` | POST | `TwoFactorChallengeInput` (the pending token plus **exactly one** of `code` / `recoveryCode`) | the same body the password sign-in returns, plus `recoveryCodesLeft` when a recovery code was spent, and the session cookie (public; `byIp` limited, plus five tries per ticket and eight per account — see "Two-factor sign-in"). It accepts a ticket from either first step — a password (`TWOFA_PENDING`) or a Microsoft sign-in (`TWOFA_PENDING_MICROSOFT`) — and the ticket's purpose decides one thing only: the `LOGIN` row's `method`, `"password"` or `"microsoft"`, written with `twoFactor: true` |
| `/api/auth/forgot-password` | POST | `ForgotPasswordInput` | `{ sent: true }` — **the same body, status and bytes whatever the address was**: with an account, without one, deactivated, or a contractor whose access has run out. Public; `byIp` limited to 3 an hour **and** 3 an hour per address asked about. Answers the dormant sentence (503) while email is not set up, and sends nothing |
| `/api/auth/reset-password` | POST | `ResetPasswordInput` | `PasswordChangedDTO` — **no session, no cookie** (public; `byIp` limited to 10 an hour) |
| `/api/auth/set-password` | POST | `SetPasswordInput` | `PasswordChangedDTO` — accepting an invitation; also marks the address verified. **No session, no cookie** (public; `byIp` limited to 10 an hour) |
| `/api/auth/logout` | POST | — | `{ signedOut: true }` |
| `/api/auth/microsoft` | GET | — | 302 to Microsoft's sign-in (`login.microsoftonline.com/organizations/oauth2/v2.0/authorize`, scopes `openid profile email`, code + PKCE), with the attempt sealed in a ten-minute httpOnly cookie. **Public**; `byIp` limited to 20 a minute. While the `MS_GRAPH_*` pair (or `APP_BASE_URL`) is unset: 404 "not set up" and no redirect — and the login page has no button pointing here. **`?via=teams`** (the Teams tab's sign-in window, only while the Teams app is set up; otherwise 404) seals a fixed `via: "teams"` flag in the attempt that changes only how the callback ENDS — see "Teams app" |
| `/api/auth/microsoft/callback` | GET | query: `code`, `state` (or `error`) | **Public.** Signed in → session cookie set after the commit, then 302 to `homePathFor(role)`; two-factor on → 302 to `/login#mstf=<ticket>` (the address **fragment**, never a query string); **every refusal** → 302 `/login?microsoft=failed`, where the login page shows the password route's own sentence. An administrator's switch-on attempt comes back here too and lands on `/admin/integrations?microsoftSignIn=enabled\|denied\|mismatch\|taken\|switchOffFirst\|failed`. `byIp` 10 a minute **plus** 10 failures per IP per 15 minutes — see "Sign in with Microsoft" |
| `/api/auth/microsoft/enable` | GET | — | 302 to Microsoft for an administrator's own sign-in ("Switch on" on the Microsoft 365 card). Signed in, `MANAGE_INTEGRATIONS` (ADMIN), their own company only — the attempt carries their user and company id and the callback refuses any other session. `byUser`, 5 a minute. 404 "not set up" while dormant |
| `/api/teams/manifest` | GET | — | `tielora-teams-app.zip` (`Content-Disposition: attachment`, `Cache-Control: private, no-store`): `manifest.json`, `color.png`, `outline.png`. `MANAGE_INTEGRATIONS` (ADMIN), `can` then `assertCan`; **a signed-out caller, a non-admin, a contractor and a dormant deployment all get the same 404**. `byUser`, 10 a minute. No audit row |
| `/api/teams/session` | POST | `TeamsSessionInput` (**exactly one** of `ssoToken` / `handoffCode`) | **Public.** Signed in → `{ status: "SIGNED_IN" }` and the tab's own cookie `tielora_teams`; two-factor on → `{ status: "TWO_FACTOR_REQUIRED", pendingToken, expiresAt }` and nothing else; **every** failure → 401 with one sentence. Dormant → 503 "not set up". `byIp` 20 a minute **plus** 10 failures per IP per 15 minutes |
| `/api/teams/two-factor` | POST | `TwoFactorChallengeInput` | The Teams twin of `/api/auth/two-factor`: **one shared implementation** (`src/server/two-factor-step.ts`), the route decides the cookie (`tielora_teams`) and the `LOGIN` row says `via: "teams"`. Shares the ticket and per-account budgets with the browser route. Dormant → 503 |
| `/teams/tab`, `/teams/auth-end` | pages | — | The tab (read-only "Your day"; dormant → not found) and the Microsoft window's last stop. **The only page that may be framed is `/teams/tab`** — see "Teams app" |
| `/api/email/unsubscribe` | POST | query: `t` (the signed token); body `List-Unsubscribe=One-Click` from a mail client, or the page's own form | **Public, no sign-in** — the signature is the key. Switches off the one kind of email the token names for the one person it names. A mail client's one-click gets `200` and the neutral sentence as plain text; the page's form is sent back (303) to `/unsubscribe?done=1`. **The same answer for every token** — genuine, tampered, old, deactivated or missing. `byIp`, 300 a minute |
| `/api/email/unsubscribe` | GET | query: `t` | **Changes nothing** — 303 to `/unsubscribe?t=…`. Mail scanners open every link in a message, so a GET must never unsubscribe anybody |
| `/unsubscribe` (page) | GET | query: `t` | The one-button "Stop these emails?" page on the `AuthSplit` shell. Never looks the token up and is identical whatever it holds; the button posts to the route above. `byIp`, 300 a minute |
| `/api/auth/me` | GET | — | signed-in user |
| `/api/health` | GET | — | health JSON (adds `integrations` — how many companies have each chat kind switched on, numbers only: `{"slack": 0, "teams": 0}` when nobody has — `microsoft`: `{"status": "dormant"\|"configured", "connectedOrgs": n, "signInOrgs": n}` — `signInOrgs` is how many companies have Sign in with Microsoft switched on, a count and never a tenant id — and `email`: `"dormant"` or `"configured"`, a word and nothing else. `"configured"` means all three of `RESEND_API_KEY`, `EMAIL_FROM` and `APP_BASE_URL` are set, because an email with no link is no use — and `billing`: `"dormant"` or `"configured"`, a word about this deployment's own set-up and nothing about anybody's money, plan or balance — and `signups`: `"open"`, `"invite"` or `"closed"`, the mode and never a code — and `teams_app`: `"dormant"` or `"configured"`, a word and nothing else, never the app id or the host — and `ai`: `"dormant"` or `"configured"`, a word and nothing else: never a company count, a spend figure or any part of the key) |
| `/api/billing/webhook` | POST | the provider's raw JSON body, with a `Paddle-Signature` header | `{ received: true }` — **public, and nobody signs in for it**: the signature IS the authentication, checked over the raw body before anything is parsed and before any database read. 200 for anything handled, recorded or already seen (an unknown company included — never a 404); 400 for a signature that is missing, wrong or stale; 503 while the provider is not set up; 500 on anything unexpected, so the provider retries. `byIp` limited generously (600 a minute) because webhooks arrive in bursts |
| `/api/ai/ask` | POST | `AskTieloraInput` (`question` 1–500 characters, optional `projectId`; nothing else is read) | `AiAnswerDTO` (`answer`, `basedOn`) — one whole answer, never streamed, never saved. Order is the law: zod parse, signed in, **a contractor is "not found" HERE, before the key check, the company switch, the rate limit or any load**, `assertCan(ASK_ASSISTANT)`, the rate limits (per person 5 a minute and 60 an hour, per company 300 a day, keyed on the session's company → 429 with `Retry-After` and "You are asking quickly. Try again in a moment."), then the service (configured, company switch on, scoped facts, cap check, call, spend + audit). Refusals are the server's own full sentences: "I can't find that project." (another company's, a project the person is not on, or an id that does not exist — identical, and nothing is called or spent), the allowance sentence (administrator: "See Admin → Billing."; anyone else: "Ask your administrator."), "Ask Tielora could not answer just now. Try again in a minute." (no provider detail), "Ask Tielora is not set up.", "Ask Tielora is not switched on for your company." |
| `/api/integrations/microsoft/connect` | GET | — | 302 to Microsoft's sign-in (ADMIN; signed `state` binds the attempt to this person and company) |
| `/api/integrations/microsoft/callback` | GET | query: `code`, `state` (or `error`) | 302 back to `/admin/integrations?microsoft=connected\|denied\|failed\|setup` |
| `/api/integrations/microsoft/status` | GET | — | `MicrosoftStatusDTO` — **200 either way**: `{ configured: false }` while dormant (no session read, no error, and the upload tab stays hidden on that flag), or the `MicrosoftConnectionDTO` shape plus `configured: true` once the Azure app is registered |
| `/api/integrations/microsoft/drives` | GET | query: the upload target (`projectId` + one of `mainTaskId`/`disciplineTaskId`/`documentId`) | `MicrosoftDriveDTO[]` |
| `/api/integrations/microsoft/items` | GET | query: upload target + `driveId`, `itemId?` | `MicrosoftListingDTO` |
| `/api/integrations/microsoft/search` | GET | query: upload target + `driveId`, `q` | `MicrosoftListingDTO` |
| `/api/integrations/microsoft/attach` | POST | `AttachMicrosoftFileInput` (the upload meta plus `driveId`, `itemId`) | `DocumentVersionDTO` — a normal revision |
| `/api/my-tasks` | GET | — | `MyTasksDTO` (everything assigned to the signed-in person: up to 200 open tasks by deadline **plus** the 50 most recently completed, read in two windows so history never crowds out live work, with `truncated`; `totals` counted in the database over all of it) |
| `/api/my-tasks/brief` | GET | — | `BriefDTO` ("Your day" — due today, overdue with days over, newly unblocked in the last 24 hours, mentions in the last 24 hours, awaiting your review, the announcements running for you, and **waiting for your acknowledgement** (the running announcements that asked this person to confirm and that they have not — always empty for a contractor); every section capped at 10 with its true `total` beside it. **For a contractor the announcements section is their "Notices"**: the running announcements somebody explicitly included them in, each line carrying the notice itself in `body` and an empty `linkUrl`, because there is no page they may open) |
| `/api/my-tasks/gantt` | GET | — | `GanttDTO` (only the signed-in person's discipline tasks, grouped under their main tasks; bounded — open work plus work whose deadline fell inside the last 90 days, 300 bars max) |
| `/api/favorites` | GET | — | `FavoriteDTO[]` (the signed-in person's own shortcuts, newest first, 50 max; deleted targets and anything in a project they may no longer see are skipped) |
| `/api/personal-tasks` | GET | — | `PersonalTaskDTO[]` (the signed-in person's own list, open items first, then by `sortOrder` so newly added lines lead, 200 max) |
| `/api/posts/announcements` | GET | — | `PostDTO[]` (the announcements still running for this person's audiences — company-wide, their projects, their department(s) — newest first, 50 max, each flagged `dismissed`, plus `requiresAck`, this person's own `acked` / `ackedAt`, and `ackProgress` — the "N of M" and the outstanding names, **sent only to the post's author and to an administrator**, `null` for everybody else. Not found for a contractor) |
| `/api/posts/audiences` | GET | — | `PostAudienceDTO[]` (the noticeboard tabs this person may read, each with `canPost` / `canModerate`. An ADMIN gets every project and discipline of their OWN company) |
| `/api/admin/export/status` | GET | — | `WorkspaceExportStatusDTO` (ADMIN only; where this company's export has got to, derived at read time from the audit trail and the file on disk. Carries the raw download token when one is ready, which is why it is only ever answered to an administrator of that company) |
| `/api/admin/export/download` | GET | query: `token` | the ZIP stream (`Content-Disposition: attachment`, `Cache-Control: private, no-store`). **Two keys, not one**: the token AND a signed-in ADMIN of the company whose data it is. Consumes nothing — the same link works until it expires |
| `/api/account/export` | GET | — | one person's own data as a JSON file (`PersonalExportDTO`, streamed as an attachment). Any signed-in person, contractors included; three a day per person, refused with 429 and a `Retry-After` |
| `/api/posts/board` | GET | query: `tab` (`everyone` \| `project:<id>` \| `discipline:<id>`, default `everyone`) | `BoardPostDTO[]` (roots newest first, 50 max, each with its replies oldest first, 100 max; removed posts stay as tombstones. Each root carries `attachment` — the one document it points at, resolved through **this** reader's own visibility and `null` when there is none or when they may not see it. An audience this person does not belong to is **not found**) |

Server actions live in `src/server/actions`. Each takes its `*Input` type and returns
`ActionResult<*DTO>`:

| Action | Input | Output |
|---|---|---|
| `createProject` (refused in plain English once the company's plan has no room for another live project — see "Plans and limits") | `CreateProjectInput` | `ActionResult<ProjectDTO>` |
| `updateProject` | `UpdateProjectInput` | `ActionResult<ProjectDTO>` |
| `setExternalSignoffRequired` (EDIT_PROJECT; audited like any other project setting) | `SetExternalSignoffInput` | `ActionResult<ProjectDTO>` |
| `addMember` (Team → Add a member; MANAGE_MEMBERS; someone new only — a person already on the project is refused with `fieldErrors.userId`, never overwritten) | `UpsertMemberInput` | `ActionResult<ProjectMemberDTO>` |
| `upsertMember` (the Members list's role and discipline boxes — the one place a member's seat is changed) | `UpsertMemberInput` | `ActionResult<ProjectMemberDTO>` |
| `removeMember` | `{ projectId, userId }` | `ActionResult<{ removed: true }>` |
| `upsertProjectDiscipline` | `UpsertProjectDisciplineInput` | `ActionResult<ProjectDisciplineDTO>` |
| `removeProjectDiscipline` | `{ projectId, disciplineId }` | `ActionResult<{ removed: true }>` |
| `createPhase` (ADMIN / PM; goes at the end of the sequence) | `CreatePhaseInput` | `ActionResult<PhaseDTO>` |
| `renamePhase` (ADMIN / PM) | `RenamePhaseInput` | `ActionResult<PhaseDTO>` |
| `reorderPhases` (ADMIN / PM; the FULL ordered id list, never a partial one) | `ReorderPhasesInput` | `ActionResult<PhaseDTO[]>` |
| `deletePhase` (ADMIN / PM; refused while any main task still references it) | `DeletePhaseInput` | `ActionResult<{ removed: true }>` |
| `overridePhaseLock` (ADMIN / PM; reason 5 characters minimum, writes `PHASE_OVERRIDE_APPLIED`, notifies the project with `OVERRIDE_APPLIED`) | `OverridePhaseLockInput` | `ActionResult<PhaseDTO>` |
| `setMainTaskPhase` (allowed even into a locked phase — only completing is refused) | `SetMainTaskPhaseInput` | `ActionResult<MainTaskDTO>` |
| `createMainTask` | `CreateMainTaskInput` | `ActionResult<MainTaskDTO>` |
| `updateMainTask` | `UpdateMainTaskInput` | `ActionResult<MainTaskDTO>` |
| `overrideMainTaskStatus` | `OverrideStatusInput` | `ActionResult<MainTaskDTO>` |
| `clearOverride` | `{ id }` | `ActionResult<MainTaskDTO>` |
| `createDisciplineTask` | `CreateDisciplineTaskInput` | `ActionResult<DisciplineTaskDTO>` |
| `updateDisciplineTask` | `UpdateDisciplineTaskInput` | `ActionResult<DisciplineTaskDTO>` |
| `updateDisciplineTaskStatus` | `UpdateTaskStatusInput` | `ActionResult<DisciplineTaskDTO>` |
| `completeDisciplineTask` | `{ id }` | `ActionResult<DisciplineTaskDTO>` |
| `confirmDisciplineTaskReview` (lead / PM / ADMIN, never an EXTERNAL; runs the real completion gate) | `ConfirmReviewInput` | `ActionResult<DisciplineTaskDTO>` |
| `rejectDisciplineTaskReview` (same people; note of 5 characters minimum, notifies the contractor) | `RejectReviewInput` | `ActionResult<DisciplineTaskDTO>` |
| `reopenDisciplineTask` | `{ id, reason }` | `ActionResult<DisciplineTaskDTO>` |
| `addDependency` | `AddDependencyInput` | `ActionResult<DisciplineTaskDTO>` |
| `removeDependency` | `AddDependencyInput` | `ActionResult<DisciplineTaskDTO>` |
| `createComment` (`CreateCommentInput` now also carries an optional `disciplineMentions` — the departments mentioned, as plain discipline ids; the service folds them into the stored `mentions` array as `"d:"` tokens) | `CreateCommentInput` | `ActionResult<CommentDTO>` |
| `editComment` | `{ id, body }` | `ActionResult<CommentDTO>` |
| `deleteComment` | `{ id }` | `ActionResult<{ removed: true }>` (soft delete — the thread keeps a tombstone) |
| `softDeleteDocument` (ADMIN / PM; never deletes a revision) | `{ id }` | `ActionResult<{ deleted: true }>` |
| `markNotificationRead` (own notification only — someone else's is refused) | `{ id }` | `ActionResult<NotificationDTO>` |
| `markAllNotificationsRead` (the signed-in person's unread only) | — | `ActionResult<{ count: number }>` |
| `createUser` (always into the actor's own organisation; `CreateUserInput` and `UpdateUserInput` both now carry an optional, nullable `accessExpiresAt`, which zod refuses on any role but EXTERNAL and the service clears for one. `CreateUserInput` also carries an optional `mode` — `"PASSWORD"` (left out means this, and it is the only path while email is dormant) or `"INVITE"`, which creates the account with an unusable random password hash, mints an INVITE link in the same transaction and emails it after the commit. Zod refuses a password sent with `"INVITE"` and refuses `"PASSWORD"` with none. **Both paths are refused once the plan's office-staff or contractor ceiling is reached, by the role chosen** — an invitation and a first password both end in one more account that can sign in; contractors never count as office staff; deactivated accounts and contractors whose access has ended are not counted) | `CreateUserInput` | `ActionResult<UserDTO>` |
| `updateUser` (an access end date sent for somebody who is no longer a contractor is cleared, exactly as `companyName` is; the audit row names "access end date" as a field that moved, never the date itself. **A role change between staff and contractor is a move between counts and asks the ceiling it moves into**, exactly as reactivating somebody or extending an ended contractor's access does; deactivating, renaming and same-group moves are never refused) | `UpdateUserInput` | `ActionResult<UserDTO>` |
| `deactivateUser` | `{ id }` | `ActionResult<UserDTO>` |
| `resendInvite` (ADMIN in their own company; only for somebody who has never signed in — `lastLoginAt` null — and only while email is configured. Re-issuing retires the link already in their inbox; audited with a second `EMAIL_SENT` row. Three a minute per person) | `ResendInviteInput` | `ActionResult<EmailSentDTO>` |
| `resendVerificationEmail` (the banner's action; your OWN address and nobody else's, three a minute per person. An address that is already verified answers the same `{ sent: true }` rather than an error) | — | `ActionResult<EmailSentDTO>` |
| `emailPreferencesFor` (a READ, called by `/account` for the Email card: the signed-in person's own choices and nobody else's — no id, no `assertCan`. `available` false means the card is not drawn at all. A contractor's two brief flags always read as off) | — | `EmailPreferencesDTO` |
| `setEmailPreferences` (the signed-in person's OWN choices; **no id and no `assertCan`** — the `deleteMyAccount` precedent, the only account it can reach is the session's. Zod refuses unknown fields and an empty change. A contractor's `emailDailyBrief` / `emailWeeklyBrief` are ignored. Switching the daily brief on stamps `dailyBriefEmailedAt` with now, so the first one comes the next morning. One `EMAIL_PREFERENCES_CHANGED` row only when a value really moved. Thirty presses a minute) | `EmailPreferencesInput` | `ActionResult<EmailPreferencesDTO>` |
| `beginTwoFactorEnrollment` (your own account; no input at all. Mints a fresh secret, seals it and returns the QR code, the manual key and the `otpauth://` address **once**. Switches nothing on and writes no audit row — nobody has attested to anything yet — and pressing it again simply overwrites a half-finished enrolment) | — | `ActionResult<TwoFactorEnrollmentDTO>` |
| `confirmTwoFactorEnrollment` (the first working code is the proof the app is really set up. One transaction: the enabled date, the step that code spent, eight recovery codes and `TWO_FACTOR_ENABLED`. The codes come back **once**) | `ConfirmTwoFactorInput` | `ActionResult<TwoFactorCodesDTO>` |
| `regenerateRecoveryCodes` (needs a live code or an unused recovery code; replaces all eight, so every old one stops working, and audits `TWO_FACTOR_CODES_REPLACED`) | `TwoFactorProofInput` | `ActionResult<TwoFactorCodesDTO>` |
| `disableTwoFactor` (**a live code or an unused recovery code, never the password alone**; clears the three columns, deletes every code, audits `TWO_FACTOR_DISABLED`) | `TwoFactorProofInput` | `ActionResult<TwoFactorStatusDTO>` |
| `adminResetTwoFactor` (ADMIN, `MANAGE_USERS`, in their OWN company — another company's person is not found. **Their own account is refused**, in plain English, pointing at Your account. Audited with `TWO_FACTOR_RESET_BY_ADMIN`, notifies the person in-app with no chat copy, and never touches their sessions) | `AdminResetTwoFactorInput` | `ActionResult<{ reset: true }>` |
| `createDiscipline` | `CreateDisciplineInput` | `ActionResult<DisciplineDTO>` |
| `updateDiscipline` | `UpdateDisciplineInput` | `ActionResult<DisciplineDTO>` |
| `updateTaskDates` (Gantt drag) | `UpdateTaskDatesInput` | `ActionResult<MainTaskDTO \| DisciplineTaskDTO>` |
| `toggleFavorite` (stars or un-stars in one press; only something you may see; no audit row) | `ToggleFavoriteInput` | `ActionResult<{ favorited: boolean }>` |
| `createPersonalTask` (own list only; no audit row) | `CreatePersonalTaskInput` | `ActionResult<PersonalTaskDTO>` |
| `togglePersonalTask` (own list only — someone else's item does not exist) | `TogglePersonalTaskInput` | `ActionResult<PersonalTaskDTO>` |
| `deletePersonalTask` (own list only; a private jotting has no audit trail to keep) | `DeletePersonalTaskInput` | `ActionResult<{ removed: true }>` |
| `saveIntegration` (ADMIN in their own company; the address is validated per kind and never returned) | `SaveIntegrationInput` | `ActionResult<OrgIntegrationDTO>` |
| `setIntegrationEnabled` (ADMIN; needs an address saved first) | `SetIntegrationEnabledInput` | `ActionResult<OrgIntegrationDTO>` |
| `setEventToggles` (ADMIN; all eight keys are saved together — the six notification copies plus the daily and weekly briefs) | `SetEventTogglesInput` | `ActionResult<OrgIntegrationDTO>` |
| `sendTestMessage` (ADMIN; rate limited hard — five a minute per person, because each press posts into a real channel) | `IntegrationKindInput` | `ActionResult<IntegrationTestResultDTO>` |
| `deleteIntegration` (ADMIN; removes the address with the connection, audit rows stay) | `IntegrationKindInput` | `ActionResult<{ removed: true }>` |
| `disconnectMicrosoft` (ADMIN; deletes the stored tokens, audit row stays. Connecting is a browser journey to Microsoft, so only this half can be an action) | — | `ActionResult<{ removed: true }>` |
| `microsoftSignInStatus` (a READ rather than an action, called by `/admin/integrations` the way `billingStatus` is: ADMIN of their own company, `MANAGE_INTEGRATIONS`. Whether sign-in is on, the domain, who switched it on and when — all three read from the latest `MICROSOFT_SIGNIN_ENABLED` audit row, because nothing else is stored for it — how many people are linked (a count), and whether `APP_BASE_URL` is set. Never a tenant id or anybody's Microsoft id) | — | `MicrosoftSignInStatusDTO` |
| `disableMicrosoftSignIn` (ADMIN, `MANAGE_INTEGRATIONS`, own company only — no id in the input. Forgets the company's `entraTenantId`, clears every Microsoft link in THAT company, retires any Microsoft sign-in ticket still waiting for a code there, and audits `MICROSOFT_SIGNIN_DISABLED` with `peopleUnlinked`. **Signs nobody out.** Switching on is a browser journey to Microsoft, so only this half can be an action. Ten presses a minute) | — | `ActionResult<{ removed: true }>` |
| `createPost` (`POST_ANNOUNCEMENT` / `POST_BOARD` by kind; exactly one audience; an announcement may carry an expiry and notifies its audience. `CreatePostInput` also carries three optional flags, each meaning "no" when left out: `requiresAck` — announcements only, and only from an ADMIN or PROJECT_MANAGER; `includeExternals` — announcements only, company-wide or one project, never a department and never a board; and `documentId` — BOARD root posts on a PROJECT board only, checked through the documents service's own loader so a miss is not-found) | `CreatePostInput` | `ActionResult<PostDTO>` |
| `replyToPost` (BOARD only, one level deep — a reply's parent is always a root post; anybody who may READ that board may reply) | `ReplyToPostInput` | `ActionResult<PostDTO>` |
| `editPost` (author, or an ADMIN correcting one) | `EditPostInput` | `ActionResult<PostDTO>` |
| `deletePost` (author, or whoever moderates that board; soft delete — the feed keeps a tombstone) | `DeletePostInput` | `ActionResult<{ removed: true }>` |
| `dismissAnnouncement` (own dashboard only; **no audit row** — personal read state, like marking a notification read. Refused, in plain English, while an announcement that requires acknowledgement has not been acknowledged by that person) | `DismissAnnouncementInput` | `ActionResult<{ dismissed: true }>` |
| `acknowledgePost` (any INTERNAL member of the announcement's audience who may read it; one row per person per post, pressing it twice is the same acknowledgement; **writes one `POST_ACKNOWLEDGED` audit row** — the deliberate opposite of a dismissal. Not found for a contractor, for a non-member, and for an announcement that never asked) | `AcknowledgePostInput` | `ActionResult<PostDTO>` |
| `setBroadcastPolicy` (ADMIN in their own company; audited with `BROADCAST_POLICY_CHANGED`) | `SetBroadcastPolicyInput` | `ActionResult<BroadcastSettingDTO>` |
| `startWorkspaceExport` (ADMIN, `EXPORT_ORG`; five presses a minute per person **and** one export per company per 24 hours, the second enforced in the service against the last `EXPORT_STARTED` audit row. Writes `EXPORT_STARTED`, then fires the build off and returns immediately) | — | `ActionResult<WorkspaceExportStatusDTO>` |
| `deleteMyAccount` (any signed-in person, contractors included; **no id and no `assertCan`** — the only account it can reach is the session's. Typed confirmation `"DELETE"`. Anonymises in one transaction, ends every session, writes one name-free `ACCOUNT_DELETED` row. Refused for an ADMIN who is their company's last active one. Three presses a minute) | `DeleteMyAccountInput` | `ActionResult<AccountDeletedDTO>` |
| `requestWorkspaceDeletion` (ADMIN, `DELETE_ORG`; the workspace's own name typed exactly. Sets `deleteRequestedAt` / `deleteRequestedById`, writes `WORKSPACE_DELETION_REQUESTED` and notifies every other administrator in-app) | `RequestWorkspaceDeletionInput` | `ActionResult<WorkspaceDeletionDTO>` |
| `billingStatus` (a READ rather than an action, called by `/admin/billing` the way `workspaceExportStatus` is: ADMIN of their own company, `MANAGE_BILLING`. Plan, usage and limits — every number counted at read time — plus `provider`: whether the four environment variables are set, whether we hold a subscription id, and whether the last payment signal we were sent was a failure. No price, no card, no invoice, no renewal date: none of that is stored here) | — | `BillingStatusDTO` |
| `startUpgrade` (ADMIN, `MANAGE_BILLING`; no input at all. Asks the provider for a checkout, audits `BILLING_CHECKOUT_STARTED` **without the address**, and returns the address for the browser to navigate to. Refused in plain English while the provider is dormant, when the company is already on Pro, and when the provider hands back an address it does not host itself. Ten presses a minute per person) | — | `ActionResult<BillingRedirectDTO>` |
| `openBillingPortal` (ADMIN, `MANAGE_BILLING`; no input. Mints a FRESH single-use portal address every press — never cached, never stored — audits `BILLING_PORTAL_OPENED` without it, and returns it. Refused plainly while dormant and while no subscription is on file. Ten presses a minute per person) | — | `ActionResult<BillingRedirectDTO>` |
| `aiSettingsFor` (a READ rather than an action, called by `/admin/integrations` the way `billingStatus` is: ADMIN of their own company, `MANAGE_INTEGRATIONS`. Whether this deployment has the key, the company's two switches and the plan's monthly allowance in dollars — never the key) | — | `AiSettingsDTO` |
| `setAiSettings` (ADMIN, `MANAGE_INTEGRATIONS`, own company only — no id in the input. Switches **Ask Tielora** and/or **AI-written briefs** on or off; a switch left out is left alone. Refused in plain English while this deployment has no key. Audits `AI_SETTINGS_CHANGED` (who, which switch, on or off) inside the same transaction, and only when something actually changed. Ten presses a minute per person) | `SetAiSettingsInput` | `ActionResult<AiSettingsDTO>` |
| `cancelWorkspaceDeletion` (ANY ADMIN of that company during the grace period; no typed confirmation — undoing a dangerous thing should be the easiest press on the screen. Clears both columns, writes `WORKSPACE_DELETION_CANCELLED`, notifies the administrators) | — | `ActionResult<WorkspaceDeletionDTO>` |

## Notifications and the deadline sweep

- **`notify()` (`src/server/services/notify.ts`) is the only way a Notification row is written by a
  person's action.** Every service already calls it *after* its transaction has committed, so a
  problem saving notifications can never undo the change that caused them — failures are logged and
  swallowed. It skips the actor, skips duplicates inside one call, and skips deactivated people.
  - **It sends two kinds of copy, both after the rows are committed and neither awaited**: the
    company's chat copy (see "Chat delivery") and, person by person, an **alert email** to each
    recipient who switched alerts on and has a confirmed address (see "Email" below). The company's
    chat toggles have no say in the email, and the person's email choice has no say in the chat.
  - **It takes exactly one option, `{ chatCopy: false }`, and it means "no copies" — chat AND
    email.** It writes the in-app rows and sends nothing anywhere else. The option kept its name
    when email arrived; read it as "copies". Two callers use it: the contractors' half of an
    announcement that included them, which is the same news with a different link (see "Contractor
    notices") — the chat channel is the company's own and has already had that announcement once,
    and the contractor reads it on their own brief page — and the two workspace-deletion messages to
    a company's administrators, which borrow `ANNOUNCEMENT` for their shape but are not noticeboard
    news, so neither the `announcements` chat toggle nor an alert email (which would arrive worded
    as an announcement) may carry them.
- **Marking a notification read writes no `ActivityLog` row.** Read state is a personal preference,
  not project work; the audit trail records project work only. This is the one documented exception
  to house rule 1.
- **A daily brief writes nothing at all.** Both briefs are reads: no notification, no audit row, no
  stored snapshot. See "Chat delivery" below for the digest's own deviation.
- **Dismissing an announcement writes no `ActivityLog` row either** — hiding a notice from your own
  dashboard is personal read state, exactly like marking a notification read. Posting, replying,
  editing, removing and changing the broadcast setting all append one, inside the same transaction.
  **Acknowledging one DOES append a row** (`POST_ACKNOWLEDGED`), and the contrast is the point:
  a dismissal is your own view of a notice, an acknowledgement is an attestation the person who
  posted it relies on. Same table shape (`PostDismissal` / `PostAck`), opposite kind of act.
- **Favorites and personal to-do items write no `ActivityLog` row either**, for exactly the same
  reason: starring a project and jotting a private reminder are personal preferences, not project
  work. Same documented exception, same rule — everything else in `src/server/services` still
  appends its audit row inside the transaction.
- **Dismissing the "verify your email" banner writes nothing at all** — not an audit row, not a
  database row of any kind. It is a `sessionStorage` flag that is gone at the next full sign-in.
  Everything the emailed links themselves do — sending one, resetting a password, accepting an
  invitation, verifying an address — appends its audit row inside the transaction, as always.
- **The sweep** (`src/server/sweep.ts`, started by `src/instrumentation.ts` in the Node runtime only,
  once per process — first run ~60 seconds after boot, then hourly) sends `DEADLINE_APPROACHING` for
  open tasks due inside 48 hours and `OVERDUE` for open tasks past their deadline: discipline tasks
  to their assignee, main tasks to their owner.
  - Every run takes a **Postgres advisory lock** (`pg_try_advisory_xact_lock`, key `728431001`) inside
    the transaction that does the work, and skips the run if another instance holds it. A
    transaction-scoped lock is always released when the transaction ends, which a session-scoped lock
    cannot promise behind a connection pool.
  - **Sent exactly once**, without a new column (the schema is frozen): a notification's `linkUrl`
    identifies the task, so the sweep looks for a row of the same type, for the same person, with the
    same link. `OVERDUE` is once per person per task, ever; `DEADLINE_APPROACHING` only counts a row
    created inside the current 48-hour window, so moving a deadline out earns a fresh warning.
  - **The same locked pass also warns about contractor access running out**
    (`sweepAccessExpiryNotifications()` in `src/server/services/notifications.ts`): an EXTERNAL whose
    `accessExpiresAt` falls inside the next seven days earns one `DEADLINE_APPROACHING` notification
    to **the administrators of that contractor's own company** and nobody else — the tenant rule, in
    the one place the sweep picks recipients. Kept quiet by the same `type` + `linkUrl` trick and no
    new column: the link carries both the person and the date
    (`/admin/users?expiring=<userId>&on=<yyyy-mm-dd>`), so the same date never warns twice and
    extending the date earns exactly one fresh warning about the new one. It writes **in-app
    notifications only** — no chat copy, because a lockout date is an administrator's housekeeping
    rather than one of the six chat events, and `DEADLINE_APPROACHING`'s chat toggle means "a task
    deadline is near".
  - **The same locked pass also carries out workspace deletions whose seven days have run out**
    (`sweepWorkspaceDeletions()` in `src/server/services/workspace-deletion.ts`). It is the one
    thing on this list that is irreversible, which is exactly why it sits inside the advisory lock:
    two copies of the app must never both be deleting the same company. The rows go inside the
    transaction; the FILES are removed by `removeDeletedWorkspaceFiles()` after it commits, the same
    road the chat copies take. A late sweep deletes late, never never.
  - **After the transaction commits, the same run sends its copies, each step on its own
    30-second budget** (checked after each send, so one always goes): the reminders' chat copies
    (`deliverSweepReminders`), then **the reminders' alert emails** (`emailSweepReminders` — the
    locked pass also returns a per-person list, because the chat events are one per task per company
    and name no recipient; each email goes to the row's own person, only with alerts on and a
    confirmed address), then the chat digest (`postDailyDigests`), then **the weekly brief's chat
    card** (`postWeeklyBriefs`, its own 30-second budget), then **each person's daily brief
    email** (`sendDailyBriefEmails` — its own step, deliberately NOT inside the digest, see "Email"
    below), then **each person's weekly brief email** (`sendWeeklyBriefEmails`, the same), then
    the export-file cleanup. **The contractor access-expiry warnings and the
    workspace-deletion messages are in-app only**: an administrator's housekeeping, with no chat
    copy and no email. The locked pass never hands an access-expiry warning to the email step, and
    the deletion messages are written with `{ chatCopy: false }`, which stops both copies.
  - **Nothing else depends on the sweep having run.** Overdue is still derived at read time everywhere
    (`isOverdue()`), and an expired contractor is refused at sign-in whether or not anybody was
    warned; a skipped run costs a nudge, never correctness.
  - `SWEEP_DISABLED=1` stops the scheduler (the tests set it). `runSweepOnce()` itself ignores the
    flag so tests can call it directly.

## Comments and mentions (people and whole departments)

> You may mention a person who is on the project, or a whole department that is on the project.
> Anything else is refused in the same plain English, and a refusal never says whether the person or
> the department exists somewhere else.

- **A department mention is stored in the SAME column, with no migration.** `Comment.mentions` is a
  `String[]` of user ids; a department is kept in it as the token `"d:<disciplineId>"`
  (`DISCIPLINE_MENTION_PREFIX`, `disciplineMentionToken()` and `disciplineMentionTarget()` in
  `src/lib/zod-schemas.ts`). The schema is frozen after Milestone 1, and a second array column would
  have been an additive change nobody needs: one list of "who was mentioned" is the honest shape,
  and the read side already treats it as opaque strings. **The prefix cannot collide with a person's
  id** because every id in this app is a cuid — letters and digits only, never a colon.
- **The input names the two things separately.** `CreateCommentInput` carries `mentions` (people, as
  plain ids) and an optional `disciplineMentions` (departments, as plain discipline ids). Neither
  may contain a colon, which is what stops a browser posting a ready-made `"d:..."` token: the
  prefix is written by `createComment()` alone, after the department has been checked, so a forged
  token can never skip the check. `CommentDTO.mentions` returns the stored array as it is — a reader
  tells the two apart with `disciplineMentionTarget()` and resolves the name from the project's own
  disciplines, which every screen showing a thread already has.
- **The department check mirrors the people check.** `assertDisciplinesAreOnProject()` is the twin
  of `assertMentionsAreMembers()`: the department must have a `ProjectDiscipline` row on THAT
  project, and the project is already the actor's company's by the time the loader has run. A
  department from another company is filtered out by `orgId` and then simply not named in the
  refusal, so a miss never reveals that the id is real elsewhere.
- **Who a department mention reaches**: the project's members who work in that department, through
  `notifiableRecipients()` — the same narrowing a person mention goes through, so **a contractor is
  left out exactly as they are today, except on the discipline task assigned to them**. The actor is
  never told, and somebody who is both named by name and in the department gets **one** notification,
  the personal one. It is an ordinary `MENTIONED`, so it maps to the `mention` chat toggle and
  reaches Slack or Teams through `notify()` like any other mention.
- **The department notification never names the department**: "Layla al-Riyami mentioned your
  department on "Flare tip replacement"." One comment may mention several departments and this is
  one message to everybody it reached, so naming them would tell a contractor on their own task the
  names of departments the project screen deliberately hides from them — and a notification body is
  the one door read scoping cannot close. The comment itself says which department it was, to
  everybody who may read it.
- The audit row counts both, separately: `metadata: { commentId, mentions, disciplineMentions }`.

**Any change touching this area adds or extends a test in
`src/server/__tests__/comments.service.test.ts` in the same change** — and the tenant and contractor
halves in `org-isolation.service.test.ts` and `external-scoping.service.test.ts`, which both probe
department mentions.

## The noticeboard (announcements and the department board)

> A post has exactly ONE audience — the whole company, one project, or one discipline — and you see
> the audiences you belong to. An audience you do not belong to is **not found**, never "forbidden".

- **The audience is the pair of nullable ids on `Post`**: neither set is company-wide, `projectId`
  set is that project, `disciplineId` set is that department. Both set at once is refused in
  `can()` *and* in the service — there is no combined audience, so nobody has to guess which rule
  applies. `Post.kind` ("ANNOUNCEMENT" or "BOARD") is a plain string validated by `PostKindSchema`,
  the same choice `OrgIntegration.kind` made.
- **Who may START a post** is `POST_ANNOUNCEMENT` / `POST_BOARD` in `src/lib/permissions.ts`, and the
  two answer identically in this round: an ADMIN anywhere in their own company; a PROJECT_MANAGER on
  a project they belong to; a DISCIPLINE_LEAD in a discipline they hold a seat for (read from their
  memberships — the only place the app records who leads what). An ENGINEER posts nowhere and an
  EXTERNAL is refused before every other rule, as always.
- **The company-wide audience is additionally gated by `Organization.broadcastPolicy`**
  ("ADMIN_ONLY" / "ADMIN_PM" — the default — / "ADMIN_PM_LEAD"), and the policy is **passed into
  `can()` on the context** (`ctx.broadcastPolicy`) rather than looked up there, so the permission
  rules stay pure and touch no database. `broadcastPolicyOf()` reads an unrecognised stored value as
  the default instead of breaking, the same defensiveness `dailyBrief` carries.
- **Reading is not gated by role at all** — it is gated by audience. Everybody in the company reads
  the company-wide board; `listAudiences()` gives each person the projects they are a member of and
  the discipline(s) they work in (an ADMIN gets every project and discipline **of their own
  company**, which is the tenant rule, not an exception to it).
- **Replying is not `POST_BOARD`.** Anybody who may read a board may reply on it — that is what makes
  it a board rather than a broadcast — and a reply is **one level deep, always**: its parent must be
  a root BOARD post, checked in the service rather than trusted from the browser.
- **Nothing is hard-deleted.** A removed post keeps its place as a "Post removed" tombstone so the
  replies under it still read, exactly like a comment. Moderation follows the audience: a project
  manager removes anything on their project's board, a lead on their department's, an administrator
  anywhere — and **the company-wide board is moderated by administrators only**, even by a manager
  who may post to it.
- **An announcement notifies its audience; a board post notifies nobody.** The fan-out excludes
  contractors (`role: { not: "EXTERNAL" }`, the same filter `projectAudience()` carries) and goes
  through `notify()`, so it cannot leave the company. **A direct reply notifies the post's author
  only**, borrowing `COMMENT_ADDED` — which maps to no chat toggle and therefore stays in the app,
  where a reply belongs. Only `ANNOUNCEMENT` reaches chat, through its own `announcements` toggle,
  **off by default**.
- **A contractor has no noticeboard.** Every read and every write answers "not found", the sidebar
  has no Messages row, and `/messages` is a 404 for them. Their daily brief is no longer always
  empty, though: it carries the announcements an author **explicitly included them in** and nothing
  else — see "Contractor notices" below. That is one read, added deliberately and opt-in; every
  other door stays exactly as shut as it was.
- **"Running" is derived, never stored**: not removed, and either no expiry or an expiry still ahead.
  A dismissal hides an announcement from that one person's **dashboard strip** only — the Messages
  page still shows what is running, and nobody can see what anybody else has hidden.

### Acknowledgements ("please confirm you have read this")

> An announcement can ask its audience to confirm they have read it. **Asking is an ADMIN's or a
> PROJECT_MANAGER's call; confirming is for anybody internal who may read it.** A dismissal is
> private read state and writes nothing; an acknowledgement is an attestation and IS audited.

- **Who may ASK.** `CreatePostInput.requiresAck` is valid on an `ANNOUNCEMENT` only, and only when
  the author's own role is ADMIN or PROJECT_MANAGER — a DISCIPLINE_LEAD whom the company's
  `broadcastPolicy` allows to announce may still only tell people, never demand a signature.
  **Enforced in the service, not in `can()`**, deliberately: `can()` answers "may you post to this
  audience", which is a question about the audience, and there is no honest way to fold "and may you
  also require a signature" into that shape. It is the same reasoning that keeps replying out of
  `POST_BOARD`. The composer's checkbox is simply **absent** for anybody else — never greyed out.
- **Who may CONFIRM.** Any INTERNAL member of the post's audience who may read it, exactly as
  replying on a board works. A miss — somebody else's project or department, another company's post,
  an announcement that never asked for one, or a removed one — is **not found**. An EXTERNAL
  contractor is refused here with everything else on the noticeboard: they have no announcements
  surface, no Acknowledge button, and they are never counted in anybody's total.
- **The audit row is deliberately UNPROJECTED and name-free.** `acknowledgePost` writes its
  `POST_ACKNOWLEDGED` row with `projectId: null` and the summary "An announcement was acknowledged".
  That is not an oversight, it is the promise above being kept: both project activity feeds read
  `ActivityLog` **by `projectId`** (`listActivity` in comments.ts and `recentActivityForProjects` on
  the dashboard) and both render `summary` and `actorName`, so a projected row naming the person
  would show "so-and-so acknowledged an announcement" to every member of the project — exactly the
  thing `ackProgress`, this section and the privacy page all say only the author and an
  administrator see. Nothing is lost from the trail: `actorId` holds who, `entityId` holds which
  announcement, `createdAt` holds when. It is the same nullable `projectId` that lets the
  organisation-level `ORG_CREATED` row exist.
- **One row, ever, and one audit row with it.** `PostAck` is unique on `[postId, userId]`; pressing
  the button twice, or in two tabs at once, is the same acknowledgement. `acknowledgePost` appends
  exactly one `POST_ACKNOWLEDGED` `ActivityLog` row inside the same transaction as the row itself.
  **This is the deliberate contrast with the dismissal exception above**: hiding a notice from your
  own dashboard is personal read state and writes nothing, while confirming you have read it is
  something the person who posted it relies on and may be asked to show. Same table shape, opposite
  kind of act.
- **Acknowledging is not dismissing, and cannot be confused with it.** An announcement that requires
  acknowledgement **cannot be dismissed until it has been acknowledged** — the service refuses it in
  plain English, and the card does not draw the ✕ at all until then, so nothing is ever offered that
  would be refused. Afterwards, dismissing behaves exactly as it does for any other announcement.
  Dismissing can therefore never make a requirement quietly disappear, and the daily brief's
  "Waiting for your acknowledgement" section names it either way.
- **"N of M", and who sees it.** `M` is the **INTERNAL audience of the post at read time** and comes
  from the same derivation the fan-out uses (`audienceMembers()`, which `announcementRecipients()`
  is now a thin wrapper around, so who was told and who is counted can never drift): company-wide is
  the active internal people of that company, a project is its internal members, a department is the
  active internal people who work in it. **Contractors are never in M**, even on an announcement
  that included them, and neither is a deactivated account — `notify()` skips both, and counting
  somebody who can never confirm would make a total nobody could ever finish. `ackProgress` is sent
  **only to the post's author and to an administrator of that company** and is `null` for everybody
  else, the same server-computed shape `canEdit` and `canDelete` take: a colleague sees their own
  state and never anybody else's. The outstanding names are capped at 20 (`OUTSTANDING_ACK_LIMIT`)
  with the true total beside them, the same capping convention every brief section follows.
- **Nothing about it is stored twice.** "Has this person acknowledged", "how many have" and "who has
  not" are all counted from `PostAck` at read time — there is no counter column and there must not
  be one, exactly as `OVERDUE` and a locked phase are derived. The daily brief's new section is the
  same data filtered to this person, computed and never stored.

### Board attachments ("point at a document instead of describing it")

> A board post can point at **one** document that already exists. It is a pointer, never a copy —
> and whether the chip appears at all is decided **when the card is read**, by the reader's own
> visibility, not when it was attached.

- **Where it is offered: a PROJECT board, on the post that starts a conversation, and nowhere else.**
  `CreatePostInput.documentId` is valid only for `kind: "BOARD"`, only with a project audience, and
  never on a reply (`ReplyToPostInput` carries no such field at all, so there is nothing to smuggle
  in). An announcement is told rather than browsed, so it carries none either.
- **Company-wide and department boards deliberately offer NO attachment this round.** The UI spec
  drew a search picker for them; picking a document with no project to scope from means searching
  across every project a person can see, which is a **new tenant-sensitive read surface** — a
  "documents I can see anywhere" route that does not exist today and that the roadmap does not need.
  It was left unbuilt rather than half-built, and the composer simply does not offer the affordance
  there, the same way nothing else in this app is ever offered greyed out.
- **The write is checked through the documents service's own loader**, not a second query:
  `documentForBoardPost()` in `documents.ts` runs `loadDocument` (live, and in the actor's company),
  proves the document is on **that** project, then `assertCanViewProject()` and
  `assertExternalMaySeeDocument()`. Another company's id, another project's id, a removed document
  and one on a project the author is not a member of all answer the same `NotFoundError` — so
  attaching can never reach further than opening already does, and no miss ever confirms an id.
- **The read is per-reader and all-or-nothing.** `visibleDocumentChips()` resolves a batch of ids
  against the reader's own visible projects (and, for a contractor, their own tasks). A document that
  has been soft-deleted since, or that sits on a project this reader is not on, simply has **no
  entry**, and `BoardPostDTO.attachment` is `null`: no placeholder, no "restricted" state, no title.
  "Nothing was attached" and "you may not see what was" are deliberately indistinguishable. A removed
  post loses its attachment with its text, exactly as it loses its title.
- **Nothing about the chip is stored.** `Post.documentId` is the whole record; the title, the
  revision number and the link are all worked out at read time, so a document renamed or revised
  after the post was written shows its truth, not a stale copy. The audit row records the id only.
- `Post.documentId` is `onDelete: Restrict` and it never bites: documents here are soft-deleted and
  never hard-deleted.

### Contractor notices (`includeExternals`)

> A contractor still has no noticeboard. What they have is a **read-only list of the announcements
> somebody chose to include them in**, on the brief page they already open every morning.

- **Who it is valid on.** `CreatePostInput.includeExternals` is an `ANNOUNCEMENT` flag, valid only on
  the **company-wide** or a **PROJECT** audience. Never a department — a contractor works on a
  project and for the company, never inside one of its departments, so there is no honest meaning
  for it there — and never a board, which reaches nobody by design. Refused in the service, in plain
  English, the same place `requiresAck` is refused and for the same reason: `can()` answers "may you
  post to this audience", not "and may you also widen who reads it". Left out means **no**, and off
  is byte-for-byte today's behaviour.
- **Who it reaches.** `externalAudienceMembers()` in `posts.ts`, kept **deliberately separate** from
  `audienceMembers()`: that one is the single derivation behind who is told AND the "M" in "N of M",
  and a contractor must never appear in the second. Company-wide reaches the company's active
  contractors; a project reaches only the contractors holding **live assigned work on that project**
  — exactly what `assertCanViewProject()` demands of them before it shows them the project at all.
  Being a `ProjectMember` is not enough, here as everywhere else.
- **The link never sends them somewhere they may not go.** Colleagues get the ordinary
  `ANNOUNCEMENT` notification pointing at `/messages?tab=…`; contractors get the **same type, the
  same words, and `/my-tasks/brief`** instead, because `/messages` is a 404 for them and a
  notification body is the one door read scoping cannot close. That is two `notify()` calls, and the
  second passes `{ chatCopy: false }` — the company's own Slack or Teams channel has already had the
  announcement once, and a second copy differing only in its link would be noise. `chatCopy` is the
  only option `notify()` takes and this is the only caller that uses it.
- **Acknowledgement never involves them.** A notice may carry both flags; a contractor still sees a
  plain read-only card, is never offered the button, is refused not-found if they ask for one anyway,
  and is never in `M`. `toPostDTO()` computes `requiresAck`, `canEdit` and `canDelete` **false for an
  EXTERNAL on the server**, rather than trusting a screen to hide them.
- **Their read surface is one function and one section.** `listNoticesForExternal()` is the only post
  read an EXTERNAL is ever answered, and `briefs.ts` puts it in the brief's existing announcements
  section. The screen relabels that section **"Notices"** for them — "announcement" implies the
  reply / dismiss / acknowledge apparatus they never get. The line carries the whole notice (title,
  body, who posted it, when) and `linkUrl` is **empty**, so the title draws as plain text rather than
  a link into a wall; `BriefItemDTO.body` exists for exactly that case and is null on every task line.
- **Nothing new is stored and nothing personal is collected.** "Included" is one boolean on the post;
  who sees it is computed at read time from work that is already recorded. The privacy page needed no
  change.

**Any change touching this area adds or extends a test in
`src/server/__tests__/posts.service.test.ts` in the same change** — and the tenant and contractor
halves in `org-isolation.service.test.ts` and `external-scoping.service.test.ts`, which both probe
the noticeboard.

## Chat delivery (Slack and Microsoft Teams)

- **Text somebody typed is never allowed to become a link in a chat channel.** A Slack mrkdwn field
  turns `<url|label>` into a link and a Teams Adaptive Card TextBlock renders `[label](url)`, so a
  task title is escaped on the way into both (`slackEscape` / `teamsEscape` in `webhooks.ts`) — the
  Slack fallback `text` included. Slack's `plain_text` header is deliberately not escaped: Slack
  never parses that field, so escaping it would only show people `&lt;`.
- **In-app notifications are the truth; a chat message is a copy.** `deliverToOrgWebhooks()`
  (`src/server/services/webhooks.ts`) is called from `notify()` **after** the notification rows are
  committed, and deliberately not awaited — nobody waits on Slack to see their own change go
  through. The hourly sweep's reminders take the same road: `sweepDeadlineNotifications()` returns
  the events it wrote and `runSweepOnce()` posts them once its transaction has committed, never
  inside it — capped at 20 per company per run **and** at a 30-second budget for the whole chat step
  (checked after each send, so one message always goes). Anything held back is a nudge; the
  notification rows are already committed.
- **Only enabled + toggled events are delivered.** Each `NotificationType` maps to one of the six
  toggles (`taskAssigned`, `mention`, `statusChange`, `overdueReminder`, `gateOverride`,
  `announcements`); `DOCUMENT_UPLOADED` and `COMMENT_ADDED` map to nothing and stay in the app —
  which is also what keeps a noticeboard REPLY in the app, since a reply is a `COMMENT_ADDED`.
  `announcements` carries a zod `.default(false)` for the same reason `dailyBrief` does: a toggle
  map saved before announcements existed keeps parsing, and reads as "off" rather than silently
  switching a company's whole chat delivery off.
- **The fan-out cannot leave the company**, for the same reason `notify()` cannot: the lookup is
  `where: { orgId, enabled: true }`, and the `orgId` is the actor's (or, in the sweep, the
  recipient's, who is always a member of that task's project).
- **The daily brief digest is a chat card, and off unless asked for.** (The chat digest itself is
  chat-only. The daily brief also exists as a **per-person email** — each person's own "Your day",
  chosen on Your account, which the company's `dailyBrief` toggle has nothing to do with; see
  "Email" below.) A seventh toggle, `dailyBrief`,
  sits beside the six notification copies; it defaults to **off**, and it is deliberately NOT part
  of `TOGGLE_FOR_TYPE` — the digest is a summary of data the app already holds, not a fan-out of any
  `NotificationType`, and the compiler refuses to let a notification type map to it
  (`FanOutToggle` in `webhooks.ts`). Because a saved `eventToggles` written before the digest existed
  has fewer keys, `dailyBrief` carries a zod `.default(false)`: an old row keeps parsing, and
  reads as "digest off", instead of silently switching a company's whole chat delivery off.
- **The digest writes no in-app notification.** This is the third documented exception to house
  rule 1, alongside marking a notification read and the favorites / personal to-do items: there is
  nothing new to record — every line of the digest is data the app already holds, and a notification
  would only be a second copy of a summary nobody asked to be notified about.
  **The daily brief EMAIL sits under this same exception rather than adding another**: it is the
  same kind of act — a read of data the app already holds, sent as a copy — and it writes no
  notification row and no audit row either, only one stamp (`User.dailyBriefEmailedAt`), exactly as
  the chat digest writes only `OrgIntegration.dailyBriefSentAt`. So the count stays as it is: this is
  the third, and the verification banner below is the fourth.
- **It goes out once a day, from the hourly sweep** (`postDailyDigests` in `src/server/sweep.ts`):
  the first run after **05:00 UTC** sends one compact card per connected, enabled, digest-toggled
  channel — one line per active project, with its progress, overdue count, blocked count and next
  gate. The admin card calls that "early morning UTC" in so many words rather than promising anybody
  a local time.
  - **Once a day, per channel.** `OrgIntegration.dailyBriefSentAt` is stamped after each company is
    dealt with, whether or not there was anything to say, so the other twenty-three runs do nothing;
    a company with no active project is sent nothing at all.
  - **Only the channels that were due are posted to.** The sweep chooses them and hands the ids to
    `deliverDailyBrief`, which posts to those and nothing else. If delivery looked them up for
    itself, a Teams channel switched on at nine in the morning would make the ten o'clock sweep post
    to Slack a second time — Slack was not due, but it was enabled.
  - **A late server sends late, not never.** The condition is "after 05:00 UTC and not yet sent
    today", not "at 05:00": a server that only comes up at 23:00 UTC sends that day's digest at
    23:00, and the next one the following morning. Missing a day entirely costs a summary, never
    anything the app depends on.
  - **Its own 30-second budget**, the same size as the reminders' and separate from it — the two
    steps run one after the other, so a slow chat tool cannot make the pair take longer than a
    minute. It is checked after each company, so one always goes, and the queue is ordered
    longest-waiting first (`dailyBriefSentAt` ascending, never-sent first) so a cut-short run serves
    the companies that missed out first next time.
- **The weekly brief is the same idea once a week** (`src/server/services/weekly-brief.ts`, sent by
  `postWeeklyBriefs` and `sendWeeklyBriefEmails` in `src/server/sweep.ts`). An eighth key,
  `weeklyBrief`, beside `dailyBrief` — `.default(false)` so an old block still parses, excluded from
  `TOGGLE_FOR_TYPE` / `FanOutToggle` the same way. Admin → Integrations shows it as "Weekly brief";
  the card says nothing about email, which is per person (`emailWeeklyBrief`, Your account).
  - **Send line: 05:00 UTC on the Monday of the current week.** A channel is due when it is enabled,
    has the toggle on, and `OrgIntegration.weeklyBriefSentAt` is null or before that line. **A late
    server sends late, but only until 05:00 UTC Tuesday**: after that the week is skipped, because a
    "this week" summary arriving on Thursday would be wrong. Missing a week costs a summary, never
    correctness. `weeklyBriefSentAt` is stamped after each company is dealt with, whether or not
    there was anything to say; a company with no active project is sent nothing. Only the due
    channels' ids go to `deliverWeeklyBrief` (the daily digest's `deliverDailyBrief` and this are
    both `deliverBrief(kind, …)`), so a channel switched on later on Monday makes only itself due.
    Its own 30-second chat budget, checked after each company, longest-waiting first.
  - **Content: "This week's brief — N active projects"**, one line per active project (capped at 12,
    then "and N more active projects"): progress now and a week ago (`progressSince()` — the same
    function the project Brief reads, so the two agree; a quiet project is still listed, "64%,
    unchanged"), late work naming BOTH kinds ("2 main tasks and 5 discipline tasks late",
    `lateCountsByProject()`) with "(N new this week)" for still-open work whose deadline day ended in
    the last seven days, blocked work (main and discipline tasks together, one shared rule in
    `src/server/services/blocked.ts`, the same number the dashboard tile shows), and mandatory documents missing on open tasks
    (`requiredDocCountsFor()`); then one "Gates opened this week" line (`gateOpenMoments()`). Nothing
    is stored. The body cap for a brief card is `BRIEF_BODY_LIMIT` (2,900 characters, under Slack's
    3,000 per section) rather than the 1,200 of a notification; the 28 KB payload cap still applies.
    The daily digest's "overdue" now names both kinds too (`lateSentence()`), deliberately.
  - **The email is per person**: active, not EXTERNAL, `emailWeeklyBrief` on, a confirmed address, only
    while email is set up, and only the active projects THAT person may see (their memberships; an
    ADMIN: all of their own company's) — nobody visible, nothing sent. Plain text, the WEEKLY unsubscribe
    link and headers, `User.weeklyBriefEmailedAt` stamped after each attempt (resumes where a stopped
    run left off), the same send line and catch-up window. One attempt plus the mail layer's one
    retry; a failure log carries the purpose and user id only. Switching the weekly email on stamps
    now, so the first comes next Monday.
  - **Nothing is stored, audited or written as a notification row** — the daily digest's
    exception, carried to the weekly summary (the chat card writes only `weeklyBriefSentAt`, the
    email only `weeklyBriefEmailedAt`). It is the same exception again, not a new kind; the
    specification numbers it the fourth documented exception, the verification banner being counted
    as the fourth above.
  - **An AI-written summary writes nothing either.** It is the fourth entry in the digest's
    "writes nothing" list (the daily chat digest, the daily brief email, the weekly brief, and now the
    summary on top of the company-wide digest): no audit row, no notification, no stored text. Its
    spend is counted in `AiUsage` and nowhere else. See "Ask Tielora and AI briefs".
- Payloads are Slack Block Kit and the Teams Adaptive Card envelope (version 1.4 pinned), both
  bounded by the 28 KB Teams cap — an oversized message is dropped rather than sent to be rejected.
  Links use `APP_BASE_URL`; unset, the message names the page instead.

**Any change touching this area adds or extends a test in
`src/server/__tests__/integrations.service.test.ts` in the same change — and the tests never touch
the network: `global.fetch` is mocked.**

## Microsoft 365 attachments (OneDrive and SharePoint)

- **An attached file is an ordinary upload.** `attachMicrosoftFile()` fetches the bytes and then
  walks the same road `/api/uploads` walks: size checked from Graph's metadata *before* anything is
  downloaded and again on what arrived, `validateUpload()` on the bytes (a renamed `.exe` is refused
  exactly as it is from a browser), `storeFile()` under a random name, then
  `uploadDocumentVersion()`. There is no second way to write a `DocumentVersion`, and the
  append-only guarantee is untouched. Where it came from is recorded in the revision's own `note`.
- **Browsing needs the permission an upload needs.** Every browse and attach route carries the
  upload target and calls `assertCanUploadTo()` (`src/server/services/documents.ts`) — the same
  function `uploadDocumentVersion` calls — before a single file name is returned. "Attach from
  OneDrive" can therefore never reach further than "upload a file" already does.
- **One connection per company, resolved from `actor.orgId` only.** `MicrosoftConnection.orgId` is
  unique and every lookup is `where: { orgId: actor.orgId }`, so another company's connection, drive
  id or file id is **not found**. Everyone in a company browses through the account its administrator
  connected; the admin card and the privacy page both say so plainly.
- **Two hosts, ever**: `graph.microsoft.com` and `login.microsoftonline.com`, checked on every
  outbound call in `src/server/services/graph.ts` (the SSRF guard, the same shape the chat webhooks
  carry). The one exception is a file download: `/content` answers 302 to a short-lived Microsoft
  content host, so the redirect is **never followed automatically** — the target is checked against
  the content-host allowlist in `src/lib/ms-graph.ts` and then fetched **without** our bearer token.
- **Tokens are encrypted at rest** (`src/lib/secret-box.ts`: HKDF from `SESSION_SECRET`, AES-256-GCM,
  keyed per purpose) and never returned, logged or written to an audit row. Microsoft retires a
  refresh token as it is used, so the new one is always saved; **one refresh is in flight per company
  at a time** (per process, like rate limiting), because racing refreshes are how a working
  connection breaks itself. A 401 buys exactly one forced refresh and one retry — then the connection
  is marked `staleAt` and the screens ask an administrator to reconnect.
- **No Microsoft JavaScript anywhere.** The picker is ours, fed by our own routes, so the strict
  Content-Security-Policy in `next.config.ts` needed no change at all.

**Any change touching this area adds or extends a test in
`src/server/__tests__/microsoft.service.test.ts` in the same change — and the tests never touch the
network: `global.fetch` is mocked.**

## Email (account links, alerts and briefs)

> An emailed link is a **hashed, single-use, expiring** thing. The raw token leaves the server once,
> inside the email; the database only ever holds its SHA-256 hash, and the same link never works
> twice.
>
> An alert or brief email is **a copy, chosen by the person it goes to**. It says what the in-app
> notification (or their own brief page) already says to that person and nothing wider, it goes only
> to an address they have confirmed, and every one carries a one-click way out.

Two families of email share one sending road (`src/server/services/email.ts`) and nothing else.
**Account links** — invitation, password reset, verification — are the three below; they are
about somebody's account, never optional, and carry no unsubscribe. **Alert and daily brief
emails** (further down) are about work, off unless the person chose them, and always carry the
unsubscribe headers and footer. The line between them is deliberate and is tested both ways.

**The retired rule.** This section used to say, and GO-LIVE and the privacy page used to promise,
that no task, comment or deadline is ever emailed. **The owner's decision of 30 Sep 2026 retired
that rule** (`docs/decisions/owner-answers-2026-09-30.md`, item 3; spec
`docs/specs/align-2026-10/microsoft-first.md`). What replaced it is narrower than "email
everything", and every limit on it below is the point: only the seven notification types that have
a chat toggle, only for people who asked, only to a confirmed address, only the row's own words.
Uploads and ordinary comments still never leave the app by email, and no SMS is ever sent.

- **Dormant until keyed, like every other integration.** `emailConfigured()` in
  `src/server/services/email.ts` is true only when `RESEND_API_KEY` **and** `EMAIL_FROM` are both
  set; `emailAvailable()` additionally requires `APP_BASE_URL`, and that is the one every screen and
  `/api/health` should ask. Keys with no base address logs **one** line and behaves as dormant —
  every one of these emails is built around a link (a link email is nothing else, and an alert or
  brief is worthless without its "open it" link and its unsubscribe link), so a link with nowhere
  to point is "not set up", not a broken email. Dormant means every send is a silent no-op returning `{ status: "dormant" }`
  and **nothing else in the app behaves differently**: tokens are still issued and consumed, so the
  flows on top can be built and tested before anybody buys a mail provider.
- **For a link email, the audit row is written BEFORE the send, inside the calling service's
  transaction.** The
  `ActivityLog` row is the record of intent; the email is the copy. `appendEmailActivity()` writes
  `entityType: "Email"`, `action: EMAIL_SENT`, `entityId` = the recipient's user id and
  `metadata: { kind, userId }` — never the token, never the link, never the address (the address is
  already on the account, which is where it belongs). Writing it first means a mail provider that is
  down or rate limiting can never leave a reset with no trace of having been asked for, and it keeps
  house rule 1 whole. The send itself then happens **after the transaction commits and is never
  awaited** — `void sendPasswordResetEmail(...)` — exactly as `deliverToOrgWebhooks()` is called.
- **Delivery is best-effort and per-process**: one attempt, one retry when Resend answers 429
  respecting `Retry-After` (capped at ten seconds), then the message is dropped with a logged line.
  A failure line carries the purpose, the recipient's user id and what went wrong — never the API
  key, the from address, the recipient's address, the link or the token. Nothing here ever throws.
  There is no queue table and no SDK: a plain `fetch` to `https://api.resend.com/emails` with a
  plain-text body, which is the whole of the copy (there is no HTML template library and there must
  not be one).
- **Three purposes, three lifetimes** (`EMAIL_TOKEN_TTL_MS` in
  `src/server/services/email-tokens.ts`): `RESET` 1 hour, `VERIFY` 24 hours, `INVITE` 7 days.
  `issueEmailToken()` returns the raw token **once** and marks every earlier live token of the same
  purpose used, so the newest link in somebody's inbox is always the only one that works.
  `consumeEmailToken()` is a single conditional update on (hash + purpose + unused + unexpired), so
  two browsers racing the same link can only ever have one winner. `previewEmailToken()` is the
  read-only twin the pages render from — looking at a link never spends it.
- **A miss never says why.** Wrong, tampered with, expired, already used, wrong purpose, or
  belonging to a deactivated account all answer the same `null`, and the screens say "this link no
  longer works" and nothing more — the same discretion the external rule's "not found" carries.
- **Verification is a nudge, never a lock.** `User.emailVerifiedAt` null means "not verified" and
  restricts nothing anywhere in the app; no route, permission or screen withholds anything because
  of it. **One place consults it, and it locks nobody out of anything**: alert and brief emails are
  sent only to a confirmed address (see below), because otherwise a mistyped address would receive
  somebody's task titles. The Email card says so and offers the existing resend button.

### Alert and daily brief emails (chosen person by person)

- **Three choices on `User`, each the person's own**: `emailAlerts`, `emailDailyBrief` and
  `emailWeeklyBrief` (sent by `sendWeeklyBriefEmails`, see "Chat delivery"). They are changed on Your
  account's Email card (`setEmailPreferences`) or switched off by an unsubscribe link — never by
  an administrator. **A company's chat toggles have no effect on email at all, in either
  direction**: alerts off means no email whatever the chat toggles say, and a company with chat
  switched off can still have people who want email.
- **Defaults.** Every existing person is off on all three — the migration's column default is
  false, and nobody agreed to any of this before. **A new account starts with alerts ON** — set by
  the code that creates it (`createUser` in both modes, contractors included, and
  `signUpOrganization()` for a company's first administrator), never by the column default — and
  both briefs OFF. The reasoning: a new person was either invited by email (so email demonstrably
  reaches them, and accepting verifies the address) or signed up themselves, alert emails are
  about their own assignments, and the way out is one click. The briefs are digests — bulk-style
  mail — so they are opt-in for everybody.
- **Only to a confirmed address** (`emailVerifiedAt` set), checked at send time for every alert,
  every reminder and every brief.
- **An alert email is one copy of one notification row.** `notify()` already reads its recipients
  (active, same company, the actor skipped, duplicates removed); that same query now also reads
  `email`, `emailAlerts` and `emailVerifiedAt`, and `alertRecipients()` keeps exactly the people
  with alerts on and a confirmed address — and nobody at all while email is dormant or when the
  type has no chat toggle. **The seven types that can be emailed are exactly the seven with a chat
  toggle** (`toggleForType(type) !== null`): `ASSIGNED`, `MENTIONED`, `STATUS_CHANGED`,
  `DEADLINE_APPROACHING`, `OVERDUE`, `OVERRIDE_APPLIED`, `ANNOUNCEMENT`. `DOCUMENT_UPLOADED` and
  `COMMENT_ADDED` never are. One email per notification row per person, sent after the rows are
  committed, **not awaited**, never throwing — `void emailAlerts(...)`, the road
  `deliverToOrgWebhooks()` takes.
- **Built from the row and nothing wider.** Subject = the row's title; body = the row's sentence,
  then "Open it in Tielora:" and the app address plus the row's own link, then the footer. Nothing
  is fetched to enrich it — no task list, no roster, no name the sentence did not already hold — so
  whatever walls `notify()` keeps (the company, the contractor) are the email's walls too. **The
  tenant rule holds because the recipient list is the one `notify()` already filters by
  `actor.orgId`**; there is no second lookup to get wrong.
- **Text somebody typed never becomes a link** (`src/lib/email-text.ts`). The email is plain text,
  and Outlook turns a bare web address into a live one — so a task titled "Sign in at
  https://evil.example" would arrive from Tielora's trusted sender with a working link. In the
  EMAIL copy only (never in the stored row), every `http://`, `https://` or `www.` run in the title
  or body becomes **"[link removed]"**; the run stops at the first non-ASCII character, so Arabic
  text written straight after an address is never swallowed with it. Control characters are
  stripped from the subject (one line, 200 characters at most) and from the body except newlines,
  and **the body is capped at 1,200 characters**, the chat card's cap. It is the email's version of
  `slackEscape` / `teamsEscape`. Dates in any email are "30 Sep 2026", in UTC, via `Intl`.
- **The flood guard: at most 20 alert emails per person per hour** (`ALERT_EMAILS_PER_HOUR`),
  counted in the process exactly as rate limiting is. The 21st is **held back** — the in-app row
  already exists — and logged with the person's id and nothing else. A person mass-assigned fifty
  tasks gets twenty emails, not fifty.
- **The sweep's reminders are emailed on the same road**, after the sweep's transaction commits,
  from a per-person list the locked pass returns (`emailSweepReminders`), on their own 30-second
  budget. Contractor access-expiry warnings and workspace-deletion messages are **never emailed** —
  see "Notifications and the deadline sweep".
- **`notify(..., { chatCopy: false })` suppresses BOTH copies.** Its two callers — the contractor
  half of an announcement and the workspace-deletion messages — get no chat copy and no email.
- **The daily brief email is each person's own "Your day"** (`sendDailyBriefEmails` in
  `src/server/sweep.ts`): `personBrief` built for that person's own actor, exactly as their brief
  page is, so it is scoped to what they may see and nothing wider. Same sections, same order, ten
  lines a section with "and N more". Internal people only.
  - **Its own step in the hourly sweep, after the chat digest and deliberately NOT inside it.**
    `postDailyDigests` returns early when no company has a chat channel with the digest on; a
    company with no chat channel at all must still get its people's emails.
  - **The same send line as the chat digest**, `digestBoundary()`: the first sweep after 05:00 UTC,
    "early morning UTC", and a late server sends late, not never. Recipients: active, not EXTERNAL,
    `emailDailyBrief` on, a confirmed address, and `dailyBriefEmailedAt` null or before today's
    line — longest-waiting first.
  - **Once a day, per person.** `User.dailyBriefEmailedAt` is stamped **after each attempt** — sent,
    failed, or a day with nothing in any section, on which **nothing is sent**. Per person rather
    than per company so a run the 30-second budget cuts short resumes exactly where it stopped (see
    the `email_preferences` amendment). Switching the brief on stamps now, so the first one comes
    the next morning rather than this afternoon.
  - **Dormant email → the whole step does nothing and stamps nothing.** It writes no notification
    row and no audit row — the chat digest's documented exception, not a new one.
- **Which emails are audited, and why the line falls there.** A **link email** writes `EMAIL_SENT`
  before the send, inside the calling transaction (above) — it is an account event somebody may
  need to prove happened. **An alert or brief email writes nothing**: it is a copy of an in-app row
  or a read of data already held, exactly like a chat copy and the chat digest, and the in-app row
  is the record. `EMAIL_SENT` stays for link emails only. **Changing a choice IS audited**:
  `EMAIL_PREFERENCES_CHANGED`, actor = the person, `metadata: { changed, via }` where `via` is
  `"account"` or `"unsubscribe-link"`, written only when a value really moved, never carrying a
  token. Consent is worth a record, so this is deliberately not another exception to house rule 1.
- **Contractors get alerts and nothing else.** Their Email card shows the Alerts switch only;
  `setEmailPreferences` ignores their two brief flags, the card reads them back as off, and the
  sender skips EXTERNAL people whatever their row says. They are emailed only for rows a contractor
  already receives — every fan-out that leaves them out in-app (`projectAudience()`,
  `notifiableRecipients()`, announcements without `includeExternals`) produces no row and so no
  email, and the contractor half of an included announcement is `{ chatCopy: false }`, so it is
  read on their brief page and never emailed.

### Unsubscribe (one click, no sign-in)

- **Every alert and brief email carries RFC 8058's two headers** —
  `List-Unsubscribe: <APP_BASE_URL/api/email/unsubscribe?t=TOKEN>` and
  `List-Unsubscribe-Post: List-Unsubscribe=One-Click` — **and those emails only**: an invitation, a
  reset and a verification email never do (`sendEmail` takes an optional `headers` argument, and
  only `sendAlertEmail` / `sendDailyBriefEmail` pass one). The body ends with a `--` footer: "Stop
  emails like this one:" and the `/unsubscribe?t=` page, then "Change all your email settings:" and
  `/account`. **No alert or brief ever goes out without its way out**: if the token cannot be
  signed or there is no base address, that email is not sent.
- **The token is signed, not stored** (`src/lib/unsubscribe-token.ts`): `<person id>.<kind>.<HMAC>`,
  HMAC-SHA256 under a key derived from `SESSION_SECRET` for its own purpose,
  `deriveKey("email.unsubscribe")` (`src/lib/secret-box.ts`). The kind is `ALERTS`, `DAILY` or
  `WEEKLY`. **No expiry**: an unsubscribe link in a two-month-old email must still work. **Why not
  an `EmailToken` row**: that is single-use (a second click would fail), it expires, issuing one
  retires every earlier one of its purpose (killing the link in every older email), its raw value
  cannot be recovered from the stored hash (so every email would need a new row), and it would add
  a row per email sent. The check is **constant time and the same work on a miss**: a malformed
  token is still signed over a placeholder and compared against a dummy signature of the same
  length, and the lookup behind it runs on a hit and a miss alike.
- **A GET never unsubscribes anybody.** Mail scanners open every link in a message, so `GET
  /api/email/unsubscribe` only answers 303 to the `/unsubscribe` page, and the page itself changes
  nothing. **Only a POST acts**: a mail client's one-click (`List-Unsubscribe=One-Click` in the
  body) gets a plain-text 200, and the page's button is sent back to the page with the "done"
  sentence.
- **The neutral page and the neutral answer.** `/unsubscribe` never looks the token up and never
  names a person, a company, an address or a kind: "Stop these emails? Press the button to
  confirm." for every token — genuine, tampered, old or none — and afterwards "Done. If that link
  was still valid, those emails have stopped. You can review all your email settings in Your
  account." **Same status and same bytes whatever the token.**
- **What a valid token does**: one conditional update (`WHERE <kind> = true`) for that person and
  that kind only, so a link pressed twice — or by a mail client and a person at once — writes
  exactly one `EMAIL_PREFERENCES_CHANGED` row with `via: "unsubscribe-link"`. A deactivated or
  anonymised account is left alone and shown the same page.
- **Generous on purpose: 300 a minute per IP**, on the route and the page alike. Gmail and Outlook
  send one-click requests for many people from a few shared addresses, and a refused one-click
  leaves somebody subscribed.
- **The known cost: rotating `SESSION_SECRET` kills every unsubscribe link already in an inbox.**
  They stop verifying, and the neutral page still points at Your account, which always works — the
  same cost the Microsoft file tokens and two-factor secrets already accept, and GO-LIVE says so.

### The four flows on top (`src/server/services/account.ts`)

- **A NO LINK EVER MINTS A SESSION.** `/api/auth/reset-password` and `/api/auth/set-password` both
  answer `PasswordChangedDTO` and set no cookie: the person signs in next, deliberately, on the
  page they are sent to. That is what keeps an **EXTERNAL contractor whose access has expired**
  out — they may reset a password like anybody else, and `getSessionUser()` and the sign-in route
  still turn them away on the strength of `accessExpiresAt`, exactly as they turn away a
  deactivated account. A link that signed somebody in would be a way past every one of those rules.
- **`/forgot-password` never says whether an address has an account** — and that means the WAIT as
  well as the bytes. Same body, same status, same bytes for a live account, a missing one, a
  deactivated one and an expired contractor; and the route **does not await the work**
  (`void requestPasswordReset(...).catch(...)`, the same road `deliverToOrgWebhooks()` takes), so a
  real account's whole transaction — retire the old links, write the new one, append the audit row
  — cannot make the answer arrive later than a missing address's single lookup. An identical body
  with a measurably different response time is still an account oracle. Two ceilings, both three an
  hour: the IP, and the address asked about, so rotating the forwarded IP buys nothing.
- **A failure line here carries a category and nothing else** —
  `{ reason: error instanceof Error ? error.name : "unknown" }`, never the raw error. A Prisma
  failure on a lookup keyed by email renders the address into its own message, which is exactly
  what this route exists not to say.
- **The request itself writes no `ActivityLog` row of its own** — it is unauthenticated, and there
  is no actor to name. What IS written, inside the same transaction as the token, is the ordinary
  `EMAIL_SENT` row through `appendEmailActivity()`, with **the recipient as the actor**: they asked
  for their own link, there is nobody else it could be, and `ActivityLog.actorId` is a real
  relation rather than a nullable system column.
- **A reset ends every session that account holds**, in the same transaction as the new password
  hash, the spent token and the `PASSWORD_RESET` audit row — the screen promises it, so the
  database keeps it. `INVITE_ACCEPTED` and `EMAIL_VERIFIED` are the other two new audit actions;
  none of the three ever carries a password, a token or a link.
- **An invitation creates an account nobody has a password for.** `createUser` with
  `mode: "INVITE"` writes an argon2 hash of 32 random bytes that are then thrown away
  (`unusablePasswordHash()`), so there is no first password to leak, to write down or to pass along
  a corridor. Accepting the invitation **marks the address verified** — the link only ever existed
  in that inbox, which is the whole of what verification asks.
- **Self-serve signup issues a VERIFY link inside its own transaction** and sends it after the
  commit, when email is available. Signing up is never blocked, slowed or failed by it in either
  direction: dormant means no token and no send, and a broken mail provider still leaves the
  company created and its administrator signed in.
- **The verification banner shows for any unverified account whenever email is configured** — an
  admin-created account with a temporary password included. That is deliberate rather than
  overlooked: a rule narrow enough to spare them (only the company's original self-serve
  administrator, say) is a rule nobody can predict from the screen, and the banner is a soft,
  dismissible line with a one-press resend. Dismissing it writes **nothing to the database** — a
  `sessionStorage` flag, gone at the next full sign-in. This is the fourth documented exception to
  house rule 1, and the smallest: hiding a nudge is not company work.
- **Every screen in this round reads one boolean, `emailAvailable()`, on the server.** The
  forgot-password page renders the dormant sentence instead of a form; the create-user dialog's
  invite toggle is simply absent and the dialog looks exactly as it always has; the banner is not
  mounted. No screen ever names a setting, a key or a provider — the same discretion
  `AdminMicrosoftCard` and the chat cards use.
- The public pages are `/forgot-password`, `/reset-password?token=`, `/set-password?token=` and
  `/verify-email?token=`, all server components on the `AuthSplit` shell. The first three render
  from `previewEmailToken()`, so **looking at a link never spends it**; `/verify-email` is the one
  that consumes on sight, because seeing it IS the confirmation, and it is `byIp` limited like any
  other anonymous entry point.
- **A mail scanner must not be able to burn a verification link.** Outlook Safe Links and Gmail's
  fetcher open every link in a message before the person does, and `/verify-email` spends its token
  on sight — so `verifyEmailWithToken()` answers a spent link by looking it up once: if it really
  was a VERIFY link, it really has been used, and that account really is verified now, the visitor
  is shown the success they earned. Nothing is revealed by saying so (they are holding the token,
  which is the only thing that could ever have proved it) and nothing changes — the moment of
  verification and its single `EMAIL_VERIFIED` row stay as they were. Every other miss still
  answers the same plain nothing. **The two password pages need none of this**: they preview on
  GET and consume only on submit, so a scanner following them changes nothing at all.

**Any change touching this area adds or extends a test in
`src/server/__tests__/email.service.test.ts` AND `src/server/__tests__/integrations.service.test.ts`
(the delivery half — alert and brief emails ride on `notify()` and the sweep, whose tests live
there), or `src/server/__tests__/email-flows.service.test.ts` (the flows on top), plus
`email-preferences.service.test.ts` / `unsubscribe.route.test.ts` for the choices and the way out
(and `src/lib/__tests__/email-text.test.ts` / `unsubscribe-token.test.ts` for the pure halves), in
the same change — with the tenant and contractor halves in `org-isolation.service.test.ts` and
`external-scoping.service.test.ts`. The tests never touch the network: `global.fetch` is mocked.**

## Two-factor sign-in

> A second factor is a code from an app on somebody's phone, and four rules hold the whole feature
> up. **No pending token ever mints a session on its own. A miss never says why. Turning it off needs
> proof of the second factor, never the password alone. An administrator's reset is audited, notifies
> the person, and is the only door once the phone is gone.**

- **Two files, and one of them is pure.** `src/lib/totp.ts` is RFC 6238 written out — HMAC-SHA1, six
  digits, a 30-second step, RFC 4648 base32 and the `otpauth://` builder — with no database, no
  clock it cannot be handed and no dependency, proved against the RFC's own published vectors in
  `src/lib/__tests__/totp.test.ts`. It never decides anything: it says which step a code belongs to,
  or nothing. Everything else — replay, lockouts, audit rows, notifications — is
  `src/server/services/two-factor.ts`.
- **The QR code is the one new dependency, and it is server-side only.** `qrcode` renders the
  `otpauth://` address to a `data:image/png` URI inside the service, so the browser loads no
  library, the strict Content-Security-Policy needed no change, and the alternative — a hand-written
  Reed-Solomon encoder — would be hundreds of lines of error-correcting maths for one picture, which
  is exactly the trade `src/lib/zip.ts` made in the other direction.
- **The secret is sealed and never leaves.** `User.totpSecretEnc` holds AES-256-GCM ciphertext under
  purpose `"twofactor.totp-secret"` (`src/lib/secret-box.ts`). It is never in a DTO, an audit row, a
  log line, a notification or either export. The QR code and the manual key leave the server once,
  at the moment somebody is setting the app up; the eight recovery codes leave once, on the screen
  that generated them.
- **A recovery code is stored as an HMAC, not a plain hash** — HMAC-SHA256 under a key derived from
  `SESSION_SECRET` for the purpose `"twofactor.recovery-code"`. This is the one place the app
  deliberately differs from `EmailToken.tokenHash`, and the reason is the input: an emailed token is
  32 random bytes, while a recovery code is ten readable characters somebody has to copy off a
  printout — 50 bits, which a plain SHA-256 table hands to anybody holding a stolen database. Keying
  it means the database alone is not enough. **The coupling that creates costs nothing new**:
  rotating `SESSION_SECRET` already makes the sealed secret unreadable, which switches two-factor
  off for that account and deletes its recovery codes in the same transaction, so unreadable codes
  can never outlive the secret they belong to.
- **A half-finished enrolment gates nothing.** A secret with no `totpEnabledAt` is somebody who
  opened the dialog and closed it again: they sign in with their password exactly as before. That is
  why "on" is the date rather than the secret.
- **The same code never works twice, and the WRITE is what proves it.** A code is valid for a good
  ninety seconds across the ±1-step window, so the step it matched is claimed with a **conditional**
  `updateMany` on (`totpLastUsedStep` null OR lower than this step) inside the sign-in transaction,
  and a count of zero is treated as a miss. Checking the column and then writing it unconditionally
  would let two requests carrying the same six digits on two tickets both pass in the same
  millisecond; only one of them can be the update that moves the step forward. A recovery code is
  single-use through the same shape of conditional `updateMany` on (hash + unused), which is the
  lock `consumeEmailToken` uses.
- **The pending ticket is an `EmailToken`, not a new table.** `EmailPurposeSchema` gains
  `"TWOFA_PENDING"` (five minutes) and it is the second purpose that is **never emailed** —
  `EmailedPurposeName` excludes it alongside `"EXPORT"`, so the compiler refuses to let one reach an
  inbox and `EMAIL_TOKEN_TTL_WORDS` needs no entry for it. It says one thing only: this person's
  password was accepted less than five minutes ago.
- **The Microsoft door leads to the same second step.** When the first step was "Sign in with
  Microsoft" rather than a password, the callback mints a **`TWOFA_PENDING_MICROSOFT`** ticket
  instead — the same five minutes, the same hashed single-use row, and the **third purpose that is
  never emailed** (`EmailedPurposeName` excludes it alongside `EXPORT` and `TWOFA_PENDING`). It
  says "this person's Microsoft sign-in was accepted a moment ago", and it exists as its own name
  for one reason only: so the second step can write the truth. `POST /api/auth/two-factor` accepts
  either ticket (`SIGN_IN_TICKET_PURPOSES`), runs exactly the same code checks, the same three
  limiters and the same replay guard, and writes the `LOGIN` row with `twoFactor: true` and
  **`method: "microsoft"` or `"password"`** according to which ticket it was. Every `LOGIN` row in
  the app — the password route's, the Microsoft callback's and this one — now carries `method`, so
  the trail says which door every sign-in came through. The ticket reaches the login page in the
  address **fragment** (`/login#mstf=…`), never a query string, a log line or a readable cookie.
- **Three limiters, and none of them is the password's.** `byIp` on the route; five wrong tries
  against ONE ticket, whose exhaustion **marks the ticket used** so the only way on is the password
  again; and eight wrong tries per account per fifteen minutes (`twoFactorAccountKey(userId)`).
  Both are keyed away from `login-account:<email>` on purpose — somebody guessing codes must never be
  able to lock the real owner out of the sign-in form. The ticket's own budget is checked before a
  single row is read, because its key is the hash of what arrived.
- **The account budget is ONE budget, and the account page shares it.** `disableTwoFactor` and
  `regenerateRecoveryCodes` count their wrong-proof refusals against the same
  `twofa-account:<userId>` key the sign-in route uses, and refuse with the house "too many attempts"
  sentence once it is spent. Without it a stolen session could grind guesses at "turn it off" all
  day, which is the same attack as guessing at the sign-in screen through a different door. A
  success forgives the count, exactly as a correct password does; only a wrong-proof refusal is
  counted, so a database failure or a "two-factor is not on" refusal never spends anybody's budget.
- **A miss is one sentence.** A wrong code, a spent recovery code, an expired ticket, a ticket that
  was already used and one that never existed all answer the same words with the same status — the
  same discretion an emailed link's "this link no longer works" carries.
- **A ROTATED `SESSION_SECRET` MUST NOT LOCK ANYBODY OUT.** Rotating it makes every sealed secret
  unreadable. When that is discovered — only ever after a password has already been accepted —
  two-factor is switched off for that account there and then, `TWO_FACTOR_RESET_SYSTEM` is written
  with the reason `"secret-unreadable-after-rotation"` and never the secret, the person is told in
  their own notifications, and the password-only sign-in carries on. A missing or too-short
  `SESSION_SECRET` is deliberately NOT treated this way — that is a deployment fault rather than a
  rotation, and it re-throws instead of quietly disarming everybody's second factor.
- **The administrator's reset is the only door once the phone is gone**, and it is
  `adminResetTwoFactor` in `src/server/services/admin.ts`, beside the other people-administration
  writes. Their OWN account is refused in plain English: an administrator holding a code turns it off
  from their own account page, and one who is not holding a code has exactly the problem this action
  solves for other people, which another administrator solves for them. It never revokes sessions —
  nothing about who that person is has changed.
- **ANY CHANGE TO A CREDENTIAL OR TO THE SECOND FACTOR RETIRES OUTSTANDING SIGN-IN TICKETS.**
  `retireSignInTickets()` (`email-tokens.ts`) marks that person's unused `TWOFA_PENDING` **and
  `TWOFA_PENDING_MICROSOFT`** rows used,
  inside the transaction that makes the change. A ticket says "this account's password was accepted a
  moment ago"; the moment that password is replaced or the second factor it was waiting for is taken
  away, that sentence is false, and a live ticket would be a five-minute window in which the OLD
  password's proof still opened the door. The callers are every place either thing moves: a password
  reset and an accepted invitation (`account.ts`), a password set by an administrator and a
  deactivation (`admin.ts`), and `disableTwoFactor` / `adminResetTwoFactor`. Deleting an account
  deletes every `EmailToken` outright, which is the same rule taken further.
- **Deleting an account takes its second factor with it** (`clearTwoFactor()` in the same
  transaction as the anonymisation), and deleting a workspace empties the table with the sessions and
  the email tokens. Neither export carries a recovery-code row, for the same reason neither carries a
  `Session` or an `EmailToken`.

**Any change touching this area adds or extends a test in
`src/server/__tests__/two-factor.service.test.ts` (the service) or
`src/server/__tests__/two-factor-signin.route.test.ts` (both halves of signing in) in the same
change** — and the tenant half in `org-isolation.service.test.ts`, which proves one company's
administrator can neither reset nor read anything about another company's second factor.

## Sign in with Microsoft

> A Microsoft login is the first way into this app that starts from an OUTSIDE party's claim about
> which company somebody belongs to, and four rules hold it up. **Identity is `tid` + `oid`, never an
> email alone. A miss never says why. Two-factor is never skipped. A login never lands in another
> company.**

It is an extra door, never a replacement: everybody's password keeps working, nobody is created by
it, and a person with no Tielora account cannot get one through it. The whole of it is
`src/server/services/microsoft-signin.ts` (the rules), `src/lib/ms-id-token.ts` (the token check,
pure) and three thin routes under `src/app/api/auth/microsoft/`.

**Who gets in — the order is law.** Everything about Microsoft's answer is validated first; only
then is a single Tielora row read.

1. **The attempt.** `GET /api/auth/microsoft` seals a random `state`, a `nonce` and a PKCE verifier
   (with the purpose, `"signin"` or `"enable"`, and the time) under AES-256-GCM
   (`seal("microsoft.signin-attempt", …)`, `src/lib/secret-box.ts`) into one cookie:
   `tielora_ms_attempt`, httpOnly, `SameSite=Lax` (Microsoft's return is a top-level navigation,
   which Lax allows), limited to the path `/api/auth/microsoft`, ten minutes. Only the verifier's
   S256 hash ever leaves the server. The callback reads the cookie and **deletes it in the same
   breath** — one attempt, one return trip — and refuses when it is missing, expired, tampered with
   or its `state` does not match (compared in constant time).
2. **The ID token** (`validateIdToken`, in this order): three parts; header `alg` exactly `RS256`
   with a `kid` ("none" and HS256 are refused, which is what stops a public key being used as an
   HMAC secret); the signature against the key Microsoft publishes under that `kid` —
   `login.microsoftonline.com/organizations/discovery/v2.0/keys`, the host the Graph guard already
   allows, cached one hour, with an unknown `kid` buying at most one early re-fetch a minute so a
   flood of made-up keys cannot turn this server into a way of hammering Microsoft; `aud` equals our
   client id; `nonce` equals this attempt's; `exp` / `nbf` with two minutes of clock tolerance and
   no more; `tid` a GUID and not Microsoft's personal-account tenant; `iss` exactly
   `https://login.microsoftonline.com/{tid}/v2.0` rebuilt from **the token's own `tid`** (the
   `/organizations/` metadata publishes a templated issuer, so it is rebuilt, never trusted); and
   `oid` present. Node's own crypto does the RS256 check — **no new dependency**. Sign-in asks for
   `openid profile email` and nothing else: no `offline_access`, no `Files.Read.All`, and **no
   Microsoft token is stored** — the code is exchanged, the ID token read, and only the two
   identifiers survive.
3. **Identity is `tid` + `oid`.** Never `email` or `preferred_username` alone — that is the
   "nOAuth" flaw Microsoft itself warns about.
4. **The company is the ONE organisation whose `entraTenantId` equals the token's `tid`.** None →
   refused. Every lookup after this is scoped to that company.
5. **Already linked**: the person whose (`microsoftTenantId`, `microsoftOid`) is (`tid`, `oid`), and
   they must belong to the company from step 4 — **checked, not assumed**. After the first sign-in
   only the `oid` is used; the email is never consulted again.
6. **First time**: only when the token carries an `email` claim **and** `xms_edov` is literally
   `true` (Microsoft vouching the address's domain is owned). The lower-cased address is looked up
   **in that company only** (`email` is globally unique, and `orgId` is still checked), and the
   account must have no link yet — one already linked to a different `oid` is refused. The link is
   **one conditional write** (`WHERE microsoftOid IS NULL`, still active, and the company still
   owning this `tid`), so two simultaneous first sign-ins have exactly one winner and a switch-off
   that committed a moment earlier cannot be undone by a link landing after it; the composite
   unique index is the last word.
7. **One transaction**: the session, `lastLoginAt`, the `LOGIN` row
   (`metadata: { reportedIp, twoFactor: false, method: "microsoft" }`) and, on a first link, a
   `MICROSOFT_IDENTITY_LINKED` row with **empty metadata**. The session cookie is set by the route
   after the commit, exactly as the password route does, then 302 to `homePathFor(role)` — so a
   contractor lands on My tasks. Deactivation and a contractor's end date refuse here exactly as at
   the password.

**The four rules, in practice.**

- **Identity is `tid` + `oid`** — steps 3, 5 and 6. The email only ever finds a person once, inside
  one company, and only when Microsoft vouches for it.
- **A miss never says why.** Wrong company, company not switched on, no matching account,
  deactivated, an expired contractor, a different Microsoft account from the one linked, an
  unverified email, a cancelled Microsoft screen, an expired or tampered attempt, Microsoft
  returning an error, a lost race: **every one** is a 302 to `/login?microsoft=failed`, and the
  login page shows `SIGN_IN_REFUSED_MESSAGE` (`src/lib/sign-in-messages.ts`) — "Incorrect email or
  password.", **the password route's own constant**, imported by both, never retyped. The log line
  carries a category and, when known, the person's id — never the email, the `oid`, the `tid`, the
  code or a token; an unexpected error is logged by its name only, because a Prisma message about a
  lookup can carry the value it looked up.
- **Two-factor is never skipped.** Somebody with Tielora two-factor on gets a five-minute
  `TWOFA_PENDING_MICROSOFT` ticket and nothing else — no session, no cookie, no `LOGIN` row, no
  `lastLoginAt` — handed to the login page in the address fragment (`/login#mstf=…`), and the same
  six-digit step as after a password (see "Two-factor sign-in"). On a person's first Microsoft
  sign-in the link itself (`microsoftOid` / `microsoftTenantId` and the `MICROSOFT_IDENTITY_LINKED`
  row) is written when the ticket is issued, before the six-digit code is accepted — harmless,
  because Microsoft has already vouched for the identity and the email, and nothing is signed in
  until the code is. Microsoft's own two-factor is a
  bonus, not a substitute. A secret made unreadable by a `SESSION_SECRET` rotation is handled
  exactly as after a password: switched off, recorded, and the sign-in carries on.
- **A login never lands in another company.** Step 4 turns the `tid` into one company before any
  person is looked up, steps 5 and 6 check the person is in it, and the link write re-checks that
  the company still owns the `tid`. A contractor signing in from their employer's own tenant has a
  different `tid` and is refused with the same sentence — only an account inside the company's own
  Microsoft tenant can use this door.

**Switching it on (per company, never typed).**

- An administrator with `MANAGE_INTEGRATIONS` presses **Switch on** in the Microsoft 365 card's
  "Sign in with Microsoft" part → `GET /api/auth/microsoft/enable` → Microsoft, where they sign in
  **as themselves**. The attempt carries their user id and company; the callback refuses unless
  the session coming back is that same administrator of that same company, still allowed to manage
  integrations.
- **The tenant is captured from the token, never typed** — so nobody can claim a tenant they merely
  know the id of. And **the Microsoft email must be vouched for (`xms_edov`) and equal their own
  Tielora email**, otherwise `mismatch`: an employee of company X cannot register a Tielora
  workspace under an unrelated address and quietly claim X's tenant.
- **One tenant, one company, product-wide** (`entraTenantId` is unique). A tenant another company
  already holds → `taken`, and that company is untouched. This workspace already holding a
  different tenant → `switchOffFirst`. The claim is one conditional update (company holding no
  tenant or this one), so two administrators pressing at once with two tenants cannot both win,
  and the unique index settles a cross-company race. A cancel at Microsoft → `denied`; anything
  else → `failed`. The outcome comes back as `/admin/integrations?microsoftSignIn=<outcome>`.
- **Switching on also links the administrator's own Microsoft account** (they proved both at once,
  with its own `MICROSOFT_IDENTITY_LINKED` row), so they can use the button straight away.
- **Nothing is stored for the card beyond `entraTenantId`.** The domain, who switched it on and
  when are read back from the latest `MICROSOFT_SIGNIN_ENABLED` row (`microsoftSignInStatus`); the
  number of people linked is counted at read time.

**Switching it off** (`disableMicrosoftSignIn`, ADMIN, own company, no input): forgets the
company's `entraTenantId`, clears **every** person's `microsoftOid` / `microsoftTenantId` **in that
company and no other**, retires any `TWOFA_PENDING_MICROSOFT` ticket still waiting there (the door
it came through has just closed), and writes `MICROSOFT_SIGNIN_DISABLED` — one transaction.
**It signs nobody out**: nothing about who anybody is has changed, and their password always
worked. It is also the recovery path when somebody's Microsoft account was recreated and their link
no longer matches — switching off and on starts fresh, matching by email once more. There is no
per-person "unlink" button, deliberately.

**What is audited, and what an audit row never contains.**

- `LOGIN` — as always, now with `method: "microsoft"`; after a second step, written by the
  two-factor route with `twoFactor: true`.
- `MICROSOFT_SIGNIN_ENABLED` — actor, the company, `metadata: { tenantId, domain }`: company facts
  only, never the administrator's `oid` or address; the domain is in the summary too.
- `MICROSOFT_SIGNIN_DISABLED` — `metadata: { peopleUnlinked: n }`.
- `MICROSOFT_IDENTITY_LINKED` — actor = the person, `metadata: {}`. **Empty on purpose**: the audit
  trail can never be edited or deleted, so it must not hold an `oid`, a `tid` or an address that
  deleting the account is supposed to clear.
- **Not audited**: a refused sign-in (unauthenticated, no actor — logged as above) and viewing the
  card. A person's two identifiers are never in a log line either; the only place a tenant id
  reaches the audit trail is the company's own `entraTenantId` in `MICROSOFT_SIGNIN_ENABLED`.

**Rate limits** (house rule 10, 429 with a plain sentence and `Retry-After`): the start route
`byIp` 20 a minute; the callback `byIp` 10 a minute (the password route's number) **plus a
failures-only counter per IP, 10 per 15 minutes**; the enable route `byUser` 5 a minute;
`disableMicrosoftSignIn` 10 a minute. **A failed Microsoft sign-in never counts against
`login-account:<email>`**: it has no password to guess, and must never let anybody lock the real
owner out of the password form. The second step after Microsoft shares the two-factor route's three
limiters, unchanged.

**Contractors** follow exactly the same path — no special case either way. They land as EXTERNAL on
My tasks, their expiry and deactivation refuse them exactly as at the password, and most will keep
using their password, because only an account inside the company's own tenant can use this door.

**The login page** (`/login`): while the `MS_GRAPH_*` pair is unset it is byte-for-byte what it
always was — no button, no line, no markup, and `?microsoft=failed` ignored (a tested
requirement). Once set, below the password form sits an "or" divider and a secondary full-width
**"Sign in with Microsoft"** — an ordinary link to `/api/auth/microsoft`, never a fetch, so no
Microsoft script is loaded and the Content-Security-Policy is unchanged — with one grey line under
it: "Works once your company's administrator has switched it on." It names no company and is the
same for everybody: the page cannot know who is visiting, and not revealing which companies use
Tielora is worth a button that sometimes cannot help. The button also needs `APP_BASE_URL` (the
sign-in callback address, `signInRedirectUri()`), the same way the admin card's Connect link does —
without it the page stays the dormant page rather than offer a button that lands on a "not set up"
answer. **Step 2c (the Teams app) reuses exactly
these columns and this validator.**

**Any change touching this area adds or extends a test in
`src/server/__tests__/microsoft-signin.route.test.ts` (the token checks, the first link and every
refusal) and `src/server/__tests__/two-factor-signin.route.test.ts` (the second step after
Microsoft) in the same change — and the tenant half in `org-isolation.service.test.ts` (a valid
token from company B's tenant never produces a session in company A, even carrying a company-A
person's exact address; a switch-on can never take another company's tenant; a switch-off clears
only its own company), and the contractor half in `external-scoping.service.test.ts`. The tests
never touch the network: `global.fetch` is mocked and the tokens are signed with a test key.**

## Teams app

> The Tielora tab inside Microsoft Teams shows a person their own "Your day", read-only. Four rules
> hold it up. **Only `/teams/tab` may be framed. The tab has its own boxed-in cookie. The Teams token
> is checked like a bank cheque and identifies by `tid` + `oid`, never email. Two-factor is still
> asked.**

It is a personal tab (`staticTabs`) in a package built in code and downloaded by an administrator.
**No bot, no new table, no migration**: the hand-off code is an `EmailToken` with the plain-string
purpose `TEAMS_HANDOFF` (the **fourth** purpose that is never emailed, excluded from
`EmailedPurposeName`, two minutes). Everything lives in `src/lib/teams-app.ts` (config, dormancy,
cookie options), `src/lib/teams-manifest.ts` (manifest + zip), `src/lib/ms-id-token.ts`
(`validateTeamsToken`), `src/server/services/teams-signin.ts`, `src/server/two-factor-step.ts`, the
routes under `src/app/api/teams/` and the pages under `src/app/teams/`.

- **Framing is allowed for exactly one page.** `next.config.ts` has two header rules: the general
  one, whose `source` is `/((?!teams/tab$).*)`, and one for `/teams/tab` alone. Both come from one
  `contentSecurityPolicy(framing)`, so **only `frame-ancestors` differs**: `'none'` (plus
  `X-Frame-Options: DENY`) everywhere, `'self'` plus an explicit list of Microsoft Teams hosts (and
  **no** `X-Frame-Options`) on the tab. Never a bare `*`, never `https:`. **`security-headers.test.ts`
  walks every `page.tsx` and `route.ts` and fails if any other URL gains a frame permission**,
  including `/teams/auth-end` (the popup is not framed). The host list is a working starting list;
  confirm it in real Teams (GO-LIVE 6b). The permission is in the build even while dormant — a
  framable "not found" page is harmless.
- **The tab's cookie** is `tielora_teams`: `HttpOnly; Secure; SameSite=None; Partitioned;
  Path=/teams`, 7 days. `Path=/teams` means **no `/api` route is ever sent it**, so no data-changing
  route can be reached with it; `Partitioned` means it only travels inside a Teams page. It points at
  the same kind of `Session` row as `nexus_session` and shares every check (`userForToken()` in
  `src/lib/auth.ts`: session not expired, person active, contractor access not ended), and
  `revokeSessions()` kills it with the rest. **`getSessionUser()` ignores it and only
  `getTeamsTabUser()` — called from `/teams/tab` alone — reads it; the tab ignores `nexus_session`.**
  The browser cookie is untouched (`SameSite=Lax`, path `/`).
- **Identity is `tid` + `oid` only.** `validateTeamsToken` is the ID-token validator's second
  "audience profile", not a second copy: the same RS256-only signature check against Microsoft's
  published keys (the same 6-hour cache and one-re-fetch-a-minute rule), the same `exp`/`nbf`, `tid`
  and rebuilt-issuer checks, `oid` present — with `aud` exactly the one configured audience (the
  client id by default), no nonce, `scp` containing `access_as_user`, and `azp` one of the two Teams
  clients. **The email is never read** (the token has no reliable verified address). The company is
  the one organisation whose `entraTenantId` equals the token's `tid`; the person is found by
  (`microsoftTenantId`, `microsoftOid`) and must belong to it. A person with no pinned `oid` uses the
  popup, which is the ordinary Microsoft sign-in (where the verified-email first-link rule lives).
  A token from another tenant, an unknown tenant, another company's `oid` — **all** are the same
  refusal, one sentence, no row.
- **The popup hand-off.** `GET /api/auth/microsoft?via=teams` seals `via: "teams"` in the attempt.
  The callback runs the **identical** identity rule (and first link) and then mints a `TEAMS_HANDOFF`
  code instead of a session: 302 to `/teams/auth-end#code=<code>` (a refusal: `#failed=1`). The end
  page hands it to the tab through Teams (`authentication.notifySuccess`) and Teams closes the
  window. The tab exchanges it once at `POST /api/teams/session` (a conditional update, so a second
  exchange matches nothing); the company must still own the person's tenant at that moment.
- **Two-factor is still asked.** With Tielora two-factor on, `/api/teams/session` returns a
  `TWOFA_PENDING_MICROSOFT` ticket and nothing else; the code step is `POST /api/teams/two-factor`,
  the **same function** as the browser route (`runTwoFactorStep(request, door)`) — the route, never
  the body, picks the cookie — with the same ticket (5 tries) and account (8 per 15 minutes) budgets.
- **Audited.** Every tab sign-in writes the ordinary `LOGIN` row in the same transaction as the
  session (`method: "microsoft"`, `via: "teams-sso"` / `"teams-popup"`, or `"teams"` after the second
  step). A refusal writes no row; reading the tab and downloading the package write nothing.
- **Read-only, on purpose.** The tab renders `personBrief(actor)` — the very function the browser
  page uses — so a contractor sees exactly their own tasks and opt-in notices (no link, no roster, no
  project they hold no work on). No form, no button that changes anything; every row opens Tielora in
  the browser through `app.openLink`. The cookie is not sent to `/api`, so the brief is worked out on
  the server and passed in, not fetched.
- **Cookie-blocked browsers** (some Safari and phones) get "Open Tielora in your browser". **The
  in-memory token fallback is deliberately NOT built** (owner decision, 30 Sep 2026).
- **`@microsoft/teams-js` is bundled from npm**, never a CDN (the CSP would block one).
- **Privacy.** The privacy page has one sentence about this cookie; no new personal data is stored.

**Any change touching this area adds or extends a test** in `security-headers.test.ts` (framing),
`teams-token.test.ts` (the token), `teams-signin.route.test.ts` (routes, cookie box, two-factor,
dormancy, download), `teams-package.test.ts`, `teams-app-screens.test.tsx`, the tenant half in
`org-isolation.service.test.ts` and the contractor half in `external-scoping.service.test.ts`. The
tests never touch the network: `global.fetch` is mocked and the tokens are signed with a test key.

## Status report (PDF and PowerPoint)

> A project's header has an **Export** button. The file is built on the spot from the same reads the
> screens use, streamed, and never stored. Nothing in it is a number the screens do not show.

- **Where it lives.** Route `src/app/api/projects/[id]/report/route.ts`; data in
  `src/server/services/report.ts` (`buildReportData` -> one `ReportData`); drawing in
  `src/server/report/` (`layout.ts` = the page plan shared by both formats, `pdf.ts`, `pptx.ts`,
  `theme.ts`). The button is `src/components/projects/export-menu.tsx`, wired into the project
  header in `project-view.tsx`.
- **One source for every number.** Progress, blocked tasks and locked phases come from
  `projectBrief()`; the headline percentage is the header's own `averageProgress`; the timeline and
  the late list come from `ganttForProject()` with the shared `isLate()`; the late counts on the
  cover are `lateCountsByProject()` (the same figure as the header's "N late" badge); required
  documents are `requiredDocCountsFor()` over the discipline tasks still open, plus one grouped
  query for the names of the missing ones. No per-row queries. The locked-phase sentence quotes the
  **blocking** phase's open count ("Construction is locked, waiting on FEED, which still has 9 main
  tasks open."). Caps: 40 main tasks on the timeline, 6 discipline bars per main task, 25 missing
  documents — each followed by "and N more", and every number still counts everything.
- **THE EXTERNAL RULE.** `isExternal(actor)` is answered first ("not found"), before the format is
  read and before any row is. A colleague who is not on the project, and another company's project,
  are "not found" too — the service turns `assertCanViewProject`'s refusal into "not found", because
  a report must never confirm that a project exists.
- **Audited, once.** `REPORT_EXPORTED` (`entityType: "Project"`, `metadata: { format }`, summary
  "«Name» exported a status report for «CODE» as PDF") is written in its own transaction AFTER the
  file is built — the `PERSONAL_EXPORT` shape — and never for a refused, rate-limited or failed
  request. The contents of the file are never recorded. Nothing else is written, to disk or database.
- **Rate limited.** `guardRead("project-report")` plus `reportExportThrottle()` (10 a minute per
  person) -> 429 with a plain message and `Retry-After`.
- **Libraries.** `pdfkit` (PDF, A4 landscape, its built-in Helvetica) and `pptxgenjs` (PowerPoint,
  16:9). No headless browser and no system package. Both are in `serverExternalPackages` in
  `next.config.ts`. The palette is copied once from `globals.css` into `theme.ts` (the libraries
  cannot read CSS variables) — change a brand token and change it there in the same edit.
- **Known limit: non-Latin text in the PDF.** pdfkit's built-in fonts draw Latin letters only, so
  a title typed in Arabic, Chinese and so on would come out as blanks. `pdf.ts` cleans every string
  (`pdfSafe`): typographic dashes and quotes become plain ones, and any other character the font
  cannot draw becomes `?`. The PowerPoint is not limited (PowerPoint substitutes a font). Embedding a
  wider font is a separate decision (it costs file size and a font licence).
- **Tests.** `src/server/__tests__/report.service.test.ts` (numbers equal the screens, audit row once
  and never on refusal, 11th export is 429, both formats' bytes and content types), plus the tenant
  half in `org-isolation.service.test.ts` and the contractor half in `external-scoping.service.test.ts`.

## Data rights, part 1: taking a copy out

> Every company can take a full copy of its own data, and every person can take a copy of their
> own. An export never crosses a company boundary, never reaches further than the person asking
> already reaches, and never carries a password, a token or a webhook address.

**Part 1 is the two exports.** Deleting an account or a workspace is part 2 below, on the same two
screens — `/admin/data-privacy` and `/account` — in the red-tinted danger section under each export
card.

### No migration, and no new table

Nothing about an export is stored in a column of its own — the schema stays frozen. Three things
already in the app carry the whole feature:

- **The audit trail is the record.** `EXPORT_STARTED` is written when an administrator presses the
  button, `EXPORT_READY` when the archive is finished. Both are organisation-level
  (`entityType: "Organization"`, `entityId` the org id, `projectId: null`, the same shape
  `ORG_CREATED` has). "Working", "ready" and "failed" are **derived at read time** from those two
  rows plus the file on disk, exactly as `OVERDUE` and a locked phase are.
- **`EmailToken` is the download bearer.** `EmailPurposeSchema` gains a fourth value, `"EXPORT"`
  (24-hour lifetime, `EMAIL_TOKEN_TTL_MS.EXPORT`), and it is the one purpose that is **never
  emailed**: it is handed to the administrator on the screen they are already looking at. The
  compiler says so — `EMAIL_LINK_PATH`, `emailLink()` and the email audit input all take
  `EmailedPurposeName` (`Exclude<EmailPurposeName, "EXPORT">`), so an export token cannot reach an
  inbox by accident. Everything else about the row is unchanged: only the SHA-256 hash is stored,
  a new one retires that person's earlier live one, and a miss answers the same plain nothing.
- **The archive is named after its own `EXPORT_STARTED` row id** (`DATA_DIR/exports/<id>.zip`).
  That is how the download route finds the file again **without any path ever being written into an
  audit row** — the row records who asked and when, and nothing else. `appendActivity()` now returns
  the id of the row it wrote, which is the only change that reaches outside this feature.

### What is in a workspace export, and what is deliberately not

One JSON file per model, holding **that organisation's rows only**: organization, users,
disciplines, projects, phases, members, project disciplines, main tasks, discipline tasks,
dependencies, required documents, documents, document versions, comments, posts, acknowledgements,
dismissals, notifications, the whole activity log, and the chat integrations. Plus `files/` — every
uploaded file of that company's document versions, under its stored name — and a plain-English
`README.txt` saying what is in the archive and what is not.

**Deliberately absent, and the README says so:**

- `User.passwordHash`. An argon2 hash is still a credential, and an export is a file that gets
  emailed around and left on laptops.
- Every `Session` and every `EmailToken` row. The same reason, one step stronger: these are live
  keys to an account.
- `OrgIntegration.webhookUrl`. A webhook address is a bearer secret (house rule 11), so the export
  shows exactly what the admin screen shows — **scheme and host** via `maskWebhookUrl()`.
- The whole `MicrosoftConnection`. Its tokens can be exchanged for new credentials; a partial row
  would be a new place to leak them, so it is left out entirely rather than half-included.
- Personal preference data — favorites and private to-do lists. They belong to the person rather
  than the company, and each person exports their own from Your account.
- **Every person's Microsoft sign-in identifiers** (`microsoftOid`, `microsoftTenantId`). The
  permanent id Microsoft gives a person belongs to that person, not to the company's record, and
  it is a key to recognising them elsewhere — so it is left out, the same way the password hash
  is.

**Also in it, on purpose:** each person's three email choices (`emailAlerts`, `emailDailyBrief`,
`emailWeeklyBrief`) and `dailyBriefEmailedAt` — the company can see who has chosen which emails,
which is its own people's settings rather than anybody's secret — and, on the organisation row,
`entraTenantId`, the company's own Microsoft directory id once Sign in with Microsoft is on:
company configuration, not personal data.

**Soft-deleted rows ARE included**, with their `deletedAt`: a removed document or project is still
part of the record the company is asking for a copy of, and the permanence rule already says the
history stays.

### How it is built, and what it costs

- **Fire-and-forget, in this process, like a chat webhook.** `startWorkspaceExport` writes the audit
  row and returns; the build runs after it. **Surviving a restart is not a requirement**: a lost job
  is one press of the button. An `EXPORT_STARTED` row with no `EXPORT_READY` row after
  `EXPORT_STALE_MS` (30 minutes) reads as **failed**, which is what stops a lost job showing
  "preparing…" forever, and a failed attempt does not spend the day's export.
- **Nothing is ever buffered.** `src/lib/zip.ts` is a hand-written **store-only (no compression) ZIP
  writer**: entries are written straight through to the file with backpressure respected, and the
  sizes and CRC follow the data (the ZIP "data descriptor", general-purpose bit 3) so a table can be
  written as JSON without first building the whole string. Only the central directory is held in
  memory — one small record per entry. Tables are read in id-ordered pages of 500. It is the same
  spirit `readBounded()` carries in `graph.ts`.
- **Why hand-written rather than a dependency:** the app needs exactly one thing — files side by
  side in a container every computer can already open — which is a 30-byte header, the bytes, a CRC
  and a directory. Two hundred lines and no supply chain, proved by `src/lib/__tests__/zip.test.ts`
  and by the service tests, which unzip the real archive and check every checksum. **Nothing ever
  shells out to a `zip` binary** — the deploy image has none.
- **A plain 4 GB limit**, and 65,535 files. This is deliberately 32-bit ZIP, not ZIP64: those are
  the format's own ceilings. Whether the company fits is checked **before a byte is written**, and
  one that does not is told so in plain English rather than handed a broken file. A ceiling reached
  part-way through anyway (the JSON tables are not weighed in advance) throws `ZipLimitError`, which
  `buildExport` treats exactly as it treats a `ServiceError`: its wording reaches the screen, because
  "export it in parts" is something an administrator can act on and "something went wrong" is not.
- **A write that fails is a failed export, never a crashed server.** `ZipWriter` attaches its
  `error` listener in the constructor, before a byte is written: a Node write stream with no
  listener turns a full disk or a revoked permission into an *unhandled* `error` event, which takes
  the whole process down — every request in flight with it, for a background job nobody was waiting
  on. The failure is recorded and re-thrown from the next `push()` or `finish()`, so the job's own
  try/catch sees it like anything else and the screen offers "try again".
- **The export is not a listing**, so it does not use the helpers in `src/lib/db.ts` (house rule 2):
  it includes soft-deleted rows and reads in pages. Every query is still anchored to the
  organisation through `User.orgId`, `Discipline.orgId` or `Project.orgId`, which is what the tenant
  rule actually asks.

### The download

- **Two keys, not one.** `/api/admin/export/download?token=…` needs the token **and** a signed-in
  ADMIN of the company whose data it is (`EXPORT_ORG`, then `holder.orgId === actor.orgId`). Another
  company's administrator holding a perfectly valid token is answered **not found**, like every
  other cross-company miss: a bearer never walks past the tenant rule.
- **A GET consumes nothing.** `previewEmailToken()` is used, not `consumeEmailToken()`, so a dropped
  download can simply be started again until the link expires. It is a large file behind a session
  as well as a token, and a link that died on the first byte would be worse than useless.
- **The raw token is never stored.** The one this process minted is cached in memory; after a
  restart the next status read mints a fresh one for whichever administrator is looking, and a link
  copied before the restart stops working. That is the honest trade for storing no secret, and it
  costs a copied link, never the archive.
- **The cache is keyed per export AND per administrator** (`${exportId}:${userId}`), not per export
  alone. An `EmailToken` belongs to the person it was minted for and dies with their account, so a
  shared cache entry would hand the company's second administrator a link minted for the first —
  and the moment that first administrator was deactivated or deleted their own account, every
  download would answer "not found" while the screen went on showing a link that looked fine for
  the rest of the day. One small row each removes the whole class of problem.
- **Cleanup.** `sweepExportFiles()` runs on the hourly sweep, after its transaction (the same place
  the chat copies go), and deletes archives older than 48 hours. A finished export also deletes the
  company's earlier ones, so only the newest copy is ever on disk. Nothing depends on it having run:
  a file left behind costs disk, never correctness.

### The personal export

- **Immediate, not a job**: one person's rows, JSON rather than files, and capped at 5,000 per
  section (the sections that hit the cap are named in `truncated`). `downloadMyData()` in
  `src/server/services/personal-export.ts` builds it and the route streams it as an attachment.
- **A route rather than a server action**, for the same reason the document download is one: a
  server action returns a value to React, and this has to arrive in a downloads folder as a file.
- **Their profile includes their email choices and a yes/no, never an id.** The three
  preferences, the date of their last daily brief email, and `signedInWithMicrosoft` — true when
  their account carries a Microsoft link. **Not the `oid` or the `tid` themselves**: a file that
  gets emailed around and left on laptops has no need of an identifier that recognises them at
  Microsoft, and "yes, you have signed in with Microsoft" is the whole of what it tells them.
- **Their own reach and no further.** Their profile (never a hash), their project memberships, the
  tasks assigned to them, the comments they wrote, their notifications, their favorites, their
  private list and the announcements they acknowledged or dismissed. **A contractor's copy is
  narrowed exactly as every other read of theirs is**: `externalTaskScope(actor)` on their comments,
  and a project only when they hold live work on it — being left a `ProjectMember` is not enough,
  here as everywhere else.
- **Three a day per person**, `byUser`, refused with 429 and a `Retry-After`. The ceiling lives in
  the service (`personalExportThrottle`) so the tests can prove it.
- **One `PERSONAL_EXPORT` audit row per download**, naming the person and nothing that was in the
  file.

**Any change touching this area adds or extends a test in
`src/server/__tests__/exports.service.test.ts` in the same change** — and the tenant half in
`org-isolation.service.test.ts`, which unzips one company's archive and proves the other company's
ids appear nowhere in its bytes.

## Data rights, part 2: deleting

> A person can delete themselves, and a company can delete itself. **One is anonymisation and the
> other is removal**, and the difference is deliberate: one person's profile is theirs, but the work
> they did belongs to the company's project record — while a company's whole workspace belongs to
> nobody but that company, so when it asks for all of it to go, all of it goes.

Both live on the two screens part 1 built, in a red-tinted danger section under the export card:
`/account` and `/admin/data-privacy`.

### Deleting your own account (`src/server/services/account-deletion.ts`)

- **Any signed-in person, contractors included, and only ever themselves.** `deleteMyAccount()`
  takes no id and calls no `assertCan`: the only account it can reach is `actor.userId`, which comes
  from the session and from nowhere else. The confirmation is the fixed word `DELETE`, checked in
  zod **and** again in the service, because a service never assumes its caller parsed.
- **What goes.** In ONE transaction: `name` → `"Former member"`, `email` → `deleted+<id>@tielora.invalid`
  (a `.invalid` address by RFC 2606, so nothing can ever be delivered to it, carrying the id so the
  column's global uniqueness still holds), `passwordHash` → an argon2 hash of 32 random bytes that
  are thrown away (`unusablePasswordHash()`'s idea, reused), `jobTitle` / `companyName` /
  `disciplineId` / `accessExpiresAt` / `emailVerifiedAt` cleared, **the Microsoft link cleared**
  (`microsoftOid` and `microsoftTenantId` → null, so the permanent id Microsoft gave them is held
  nowhere — the audit rows never carried it), **all three email choices off and
  `dailyBriefEmailedAt` cleared** (an unsubscribe token needs no clearing: it is a signature rather
  than a row, and an inactive account ignores it), `isActive` false. Then every
  `Session` and `EmailToken`, and the personal-preference rows: `Favorite`, `PersonalTask`,
  `PostDismissal`.
- **What stays, and why.** Comments, completed tasks, uploaded `DocumentVersion` rows, `Post`s and
  the whole `ActivityLog`. **`PostAck` stays too**: a dismissal is private read state and an
  acknowledgement is an attestation somebody relied on (see "Acknowledgements" above) — the same
  contrast, applied one more time.
- **The rename does every screen at once, and this was checked rather than assumed.** Every DTO that
  carries a person's name resolves it through a live join off the `User` row — `authorName`,
  `assigneeName`, `uploadedByName`, `ownerName`, `createdByName`, `completedByName`,
  `overriddenByName`, `leadName`, `userName`, `actorName`, `requestedByName`, `connectedByName`. **No
  snapshot column exists anywhere**, which is what makes "Former member" true everywhere without a
  backfill.
- **`ActivityLog.summary` keeps the name it was written with, and the screens say so.** The audit
  trail is a record of what happened; rewriting it is exactly what the golden rule forbids. So the
  promise everywhere — the danger card, its modal, `/privacy` and `/terms` — is the same two
  sentences: your work shows "Former member", and entries already recorded in the activity trail
  keep the name they were written with. **Do not let one of those four drift into "nobody will ever
  see your name again"**, which is not true and is not fixable without rewriting history.
- **`Notification` is the one place a name IS frozen into stored text** — its `title` and `body` are
  sentences written at the time, e.g. "Layla al-Riyami mentioned you". So the deletion removes the
  person's notifications **in both directions**: the rows addressed to them (their own inbox) and
  the rows where they were the actor. A notification is a nudge, never a record; the audit trail is
  the record, and it stays.
- **The audit row is name-free on purpose.** `ACCOUNT_DELETED`, organisation-level
  (`projectId: null`), actor = themselves, summary "A member deleted their own account". It is
  written in the same transaction that takes the name away, so repeating the name would put it
  straight back. The OLDER audit rows keep the name they were written with — that is history, not a
  profile, and the privacy page says so in as many words.
- **The sole-administrator refusal, and the lock that makes it hold.** An ADMIN who is the last
  active administrator of their company is refused in plain English ("make someone else an
  administrator first"), server-side — the same rule `updateUser` keeps when an administrator
  demotes or deactivates the last one. **Counting them outside the transaction would be a
  check-then-act race**: a company's two administrators pressing the button in the same second
  would both count two, both pass, and leave the company with nobody able to run it and no way back
  in. So the deleting transaction opens with `SELECT id FROM "Organization" WHERE id = $1 FOR
  UPDATE` and asks again behind that lock; the second one waits, counts one, and is refused. The
  lock is transaction-scoped, so it is always released — the same reasoning the sweep's
  `pg_try_advisory_xact_lock` follows. The cheap pre-transaction count stays as well, purely so an
  obvious refusal is instant and never pays for an argon2 hash first.
  The screen shows the guidance **before** anybody types the word, computed at page load, and the
  button is never greyed out — nothing in this app is offered disabled.

### Deleting the whole workspace (`src/server/services/workspace-deletion.ts`)

- **Seven days, and the deadline is never stored.** `Organization.deleteRequestedAt` +
  `deleteRequestedById` are the whole record; `deletesOn` and `daysLeft` are derived at read time
  exactly as OVERDUE and a locked phase are, so the grace period is a constant
  (`WORKSPACE_DELETION_GRACE_MS`) and never a migration.
- **`DELETE_ORG` is its own permission**, ADMIN-only, beside `EXPORT_ORG`. Requesting needs the
  workspace's own name typed exactly; **cancelling needs nothing at all** and is open to any
  administrator of that company, not only the one who asked.
- **Nobody is locked out during the grace period.** The workspace works exactly as before. Every
  administrator is notified in-app the moment it is requested (an `ANNOUNCEMENT`-type notification
  with `{ chatCopy: false }` — see the notifications section) and sees a red, **non-dismissible**
  banner on every page, with "cancel" inline in the sentence. Non-administrators see nothing: they
  are affected, but a countdown you cannot act on is anxiety rather than news.
- **The hard delete runs inside the sweep's advisory-locked transaction** (`runSweepOnce`), so
  however many copies of the app are running, only one can ever be deleting a company. It never
  depends on having run on time: a late sweep deletes late.
- **The order is the whole trick, and it was discovered from the schema rather than guessed.**
  Deleting the `Organization` row alone does NOT work. Organization cascades to `User`,
  `Discipline`, `Project`, `OrgIntegration`, `MicrosoftConnection` and `Post` — and those cascades
  then hit foreign keys that RESTRICT: `Project.createdById`, `MainTask.createdById`,
  `Document.uploadedById`, `DocumentVersion.uploadedById`, `Comment.authorId`, `Notification.userId`,
  `ProjectMember.userId` and `Post.authorId` all pin a `User` (Prisma's default for a REQUIRED
  relation is Restrict, and only an OPTIONAL one defaults to SetNull), `MainTask.phaseId` pins a
  phase, and `Post.documentId` pins a document. So every dependent table is emptied by hand, in one
  transaction, in this order: post acks → post dismissals → posts → notifications → activity log →
  comments → required documents → document versions → documents → task dependencies → discipline
  tasks → main tasks → phases → project members → project disciplines → favorites → personal tasks →
  email tokens → sessions → **projects** → disciplines → chat integrations → Microsoft connection →
  **users** → the organisation.
- **The audit trail goes with the workspace.** GO-LIVE promises an append-only trail *within a
  living workspace*; it was never a promise to keep one company's history after that company asked
  for all of it to be deleted. This is the one documented exception to the append-only half of the
  golden rule (see THE GOLDEN RULE above), and `mutation-safety.test.ts` names the single file
  allowed to delete those rows and still forbids updating them anywhere.
- **Files are dealt with around the transaction, never inside it.** The `DocumentVersion`
  `storedFilename`s and the export archives (named after their own `EXPORT_STARTED` audit row ids,
  which is exactly why they must be read before the activity log is emptied) are collected BEFORE
  the deletes; the bytes are removed AFTER the transaction commits. A transaction that rolls back
  must not have taken anybody's documents with it, and a file that will not delete is **logged and
  left** — no row points at it any more, so an orphan costs disk space, never correctness. One log
  line per workspace, counts only: no names, no addresses, no file names.
- **Nothing is soft about it.** No archive, no tombstone, no undo. The seven days ARE the undo, and
  "Download everything" sits on the same screen — the danger card, the privacy page and the terms
  page all say to use it first.

**Any change touching this area adds or extends a test in
`src/server/__tests__/deletion.service.test.ts` in the same change** — and the tenant half in
`org-isolation.service.test.ts`. The critical one is already there: a workspace is deleted with a
second company sitting beside it, every table is asserted empty for the first and unchanged for the
second, and the second company's files are still on disk.

## Plans and limits

> A plan decides how much MORE a company may add, and nothing else. Nothing already there is ever
> hidden, locked or taken away — a company over its limit reads, opens, downloads and works exactly
> as it did the day before.

- **ONE FILE HOLDS THE NUMBERS.** `src/lib/plan-limits.ts` carries `PLANS` (the four ceilings per
  plan — projects, office staff, contractors, storage — plus the AI allowance), `planOf()`, the
  plain-English helpers and the refusal wording. There is no second copy in a component, a message,
  a route or a database column — changing a limit is an edit to that one file, and the screens and
  the services both change with it. **The numbers are settled** by the owner's answers of 30 Sep
  2026 (item 1): Free 1 project / 10 office staff / 10 contractors / 500 MB, Pro unlimited projects
  / 100 office staff / 50 contractors / 10 GB, AI allowance $2 / $25 a month. **The price is
  settled**: `PRO_PRICE` in that same file is **USD $249/month, owner-approved on 1 September 2026**
  and one flat price; Admin → Billing, the public `/pricing` page and the landing page's teaser all
  read that one constant. `users` in `PLANS` and in `PlanLimitsDTO` / `PlanUsageDTO` means OFFICE
  STAFF (the name was kept to avoid churn); `contractors` is its own ceiling and its own count.
- **`null` means unlimited** — never 0 and never a very large number, so "no ceiling" can never be
  confused with "a ceiling nobody has reached yet".
  **The one exception is `aiMonthlyUsd`**, the monthly AI allowance in US dollars: it is never
  `null`, because AI costs real money per use and no plan may be uncapped by accident. `0` means
  "this plan has no AI allowance". FREE is $2 and PRO is $25 (the owner's numbers, 30 Sep 2026).
  **Staff and contractors are real numbers on both plans** (10 / 100 and 10 / 50); `null` is legal
  in the type but nothing uses it for either.
  `planOf()` still reads an unrecognised plan as FREE, so an unreadable plan can never hand out a
  bigger allowance. It is not a fourth choke point: it is judged by `ai.ts` in dollars, before each
  call.
- **An unrecognised plan reads as FREE.** `planOf()` is the same defensiveness `broadcastPolicyOf()`
  carries, pointed in the safe direction: a value from a newer build, a typo or a blank can never
  hand a company limits nobody paid for.
- **Three choke points, and nowhere else** (`src/server/services/billing.ts`, called before the
  mutation in each case): `createProject`, `createUser` and `updateUser` (`assertUserRoom(actor,
  role)` — the role decides whether the staff or the contractor ceiling is asked; **both the
  password and the invite path, because both end in one more account that can sign in**) and `uploadDocumentVersion`, which every
  upload in the app walks through, the browser's dropzone and a Microsoft 365 attachment alike. No
  other service has to know that plans exist.
- **What is counted.** Live projects (a soft-deleted project frees its place). **Office staff** =
  active people who are not contractors. **Contractors** = active EXTERNAL accounts whose access has
  not run out. **Each is counted separately and neither adds to the other** — contractors are free
  and never take an office-staff place. A **deactivated account counts for neither**, deliberately:
  an administrator who deactivated somebody has given the place back, and the account, its work and
  its audit trail all stay where they are. **Nor does a contractor whose access has run out**:
  `getSessionUser()` and the sign-in route turn them away exactly as they turn away a deactivated
  account, so charging a company for that place would be charging for a door nobody can open. The
  contractor count uses the same rule `isAccessExpired()` uses, written as an OR (no end date, or an
  end date still inside its one-day grace) — a NULL end date under a negated comparison would quietly
  drop everybody who has none. The counts are `countOfficeStaff()` and `countContractors()` in
  `billing.ts`; `peopleGroupOf()` answers the same question for one account. And **every stored byte,
  including the revisions of soft-deleted documents**: nothing in this app ever deletes a revision
  or its file, so counting only the live ones would let a company remove a document, upload it again
  and use the same disk twice.
- **MOVING INTO A COUNTED GROUP IS TAKING A PLACE.** `updateUser` asks which group, if any, the
  person was in before and which after (`peopleGroupOf()`), and asks the ceiling of the group they
  are moving INTO whenever it is a group they were not in already. One rule covers reactivating a
  deactivated account, extending an expired contractor's access, and **changing somebody between
  office staff and contractor** (a move from one count to the other). Without it, deactivating ten
  people, adding ten more and switching the first ten back on would leave a ten-place company with
  twenty. Never asked: deactivating, renaming, changing job title, discipline or company, resending
  an invite, a move within a group, or changing the date of a contractor who is still counted. A
  test proves the question and the counts agree for every combination of role, active and date.
- **Nothing about usage is stored — with ONE exception: AI spend.** Projects, people and bytes are
  counted at read time from the rows themselves, exactly as OVERDUE and a locked phase are, and
  there is no usage column for them and there must not be one. Tokens spent at an outside provider
  are different: they cannot be recovered from anything Tielora holds, and a monthly cap is
  impossible without a running total. So `AiUsage` (one row per company per month: token counts and
  a request count, never text, never a person, never a dollar figure — dollars are worked out at
  read time at the pinned model's prices) is the one stored usage figure. See "Ask Tielora and AI
  briefs".
- **The storage cap is checked BEFORE the bytes reach disk, and again in the service.** The upload
  route judges it on the browser's own `file.size` before `storeFile()`, and `attachMicrosoftFile`
  judges it on Microsoft's declared size before a byte is fetched — the same place each already
  refuses an oversized file. `uploadDocumentVersion` checks it again on what actually arrived, as
  the backstop that no upload path can go around. Checking only in the service would still refuse
  the upload, but the file would already be on disk with no revision pointing at it: nothing in this
  app deletes an orphan, so every refused attempt would cost real space.
- **The storage sum is one aggregate query per upload, and that cost is accepted rather than
  cached.** Uploads are already rate limited (30 a minute per person), and the alternative is a
  stored total that can drift from the truth — the precise thing this app keeps refusing to add.
- **A LIMIT CHECK IS A READ FOLLOWED BY A WRITE, and here is exactly how far that is trusted.**
  Projects are checked twice: once cheaply, so an obvious refusal is instant, and **again inside
  `createProject`'s own transaction behind `SELECT id FROM "Organization" … FOR UPDATE`** — the same
  transaction-scoped lock the sole-administrator rule takes, for the same reason, so two people
  pressing "Create project" in the same second cannot both get through. **People and storage are
  deliberately left as read-then-write**: two simultaneous requests can overshoot by exactly one
  seat or one file, which is a rounding error against a ceiling, self-corrects the moment anything
  else is added, and is not worth serialising every upload in the app for. Projects get the lock
  because their ceiling is the smallest — one, on a free plan — so an overshoot is the one anybody
  would actually see.
- **GRANDFATHERING is the rule, not an exception.** Reads are never blocked. A company already over
  a limit — after a downgrade, or because a ceiling was tightened — is refused only from adding
  MORE. Three projects on a free plan means three readable projects and a refused fourth; a Free
  company with 12 office staff or 14 contractors, and a Pro company with 105 staff and 60
  contractors that drops to Free, keep everyone signed in, un-deactivated, un-re-roled and
  un-re-dated, and are refused only additions until they are back under (then only up to the
  ceiling). Those cases are tests, the people ones in
  `src/server/__tests__/billing-grandfathering.service.test.ts`.
- **The refusal is written server-side, in full, and shown exactly as it arrives.** It is
  role-branched by the server the way everything else is decided by the server: an ADMIN is pointed
  at Admin → Billing, everybody else is told to ask their administrator. The pointer is words rather
  than a link because a refusal travels as a plain string from the service to `ErrorBanner` — the
  moment a component turned part of it into a link it would be re-wording the server.
  `new-project-dialog.tsx` used to hardcode its own banner sentence and now renders `{error}` like
  every other dialog in the app.
- **A limit refusal writes NO `ActivityLog` row.** It is an ordinary validation failure, like a
  duplicate project code or a missing password, and those have never been audited: the trail records
  work that happened, and nothing happened. Reading the Billing page is a read and audits nothing
  either.
- **The Billing page is `/admin/billing`**, the fifth ADMIN_NAV row, gated by its own
  `MANAGE_BILLING` permission (ADMIN-only, beside `EXPORT_ORG` and `DELETE_ORG`). `billingStatus()`
  supplies plan, usage and limits; the meters turn `var(--status-blocked)` when a company is over
  one, and that single amber meter is **the only place in the app that says so** — no badge on the
  project list, the directory or the documents table.
- **No provider is set up yet, so there are no buttons at all** — not greyed out, not disabled with
  a tooltip, simply absent, the same discipline `AdminMicrosoftCard` follows. The dormant line says
  upgrading is not turned on and that nothing else about the plan changes meanwhile.
- **Test companies are on PRO** (`makeOrg` in the test harness), deliberately: a plan limit must
  never quietly decide the result of a test about phases, comments or documents; `makeOrg` stays
  Pro so 100 / 50 never surprise an unrelated test. The billing tests set the plan they mean with
  `setPlan()`, and put a company over a line with `bulkUsers()` rather than through the services.

**Any change touching this area adds or extends a test in
`src/server/__tests__/billing-limits.service.test.ts` in the same change** (and
`billing-grandfathering.service.test.ts` for the over-the-limit cases) — and the tenant half in
`org-isolation.service.test.ts`, which proves one company's projects, office staff, contractors and
files never count towards another company's limits, and the external half in
`external-scoping.service.test.ts`, which proves a contractor is never counted as office staff.

## Billing provider (taking the money)

> Every fact about the payment provider lives in ONE file. Nothing happens at all until four
> environment variables are set. No payment credential is stored anywhere in this app, ever.

- **ONE MODULE HOLDS THE PROVIDER.** `src/server/services/paddle.ts` carries everything this app
  knows about Paddle: `billingConfigured()` / `paddleConfig()`, the two hosts, the plain `fetch`
  with `Authorization: Bearer` (no SDK, no new dependency), minting a checkout, minting a portal
  link, the webhook signature check, reading a payload, and which event names mean what. Every
  other file — `billing.ts`, the route, the screens — only ever hears "there is a provider", "here
  is one address to navigate to" and "this webhook means ACTIVATE, DEACTIVATE or NONE". Swapping to
  the Lemon Squeezy fallback (docs/GO-LIVE.md, section 8) is a rewrite of that one file.
- **Pro is one flat price.** One price, `PADDLE_PRICE_ID_PRO`, quantity 1. There is no seat
  syncing, no quantity update and no second price; people and contractors never change what is
  charged. A second flat plan later would be one more price and one more variable, never seat
  syncing. No price, amount, card or seat count is stored anywhere in this app (already true; now a
  recorded decision, and a test checks the `Organization` and `BillingEvent` columns). The Lemon
  Squeezy fallback below stays true: it is still a rewrite of `paddle.ts` and nothing else.
- **Dormant until configured** (house rule 11), and it takes all four: `PADDLE_API_KEY`,
  `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_ID_PRO` and `APP_BASE_URL`. `PADDLE_ENV` chooses
  `sandbox-api.paddle.com` (the default, and what anything unrecognised reads as — the safe
  direction) or `api.paddle.com`. Unset means: **no buttons at all** on Admin → Billing, both
  actions refuse in plain English, the webhook answers 503 "not set up", and `/api/health` reports
  `"billing": "dormant"`. Setting the four variables is the whole activation — no migration, no code
  change, no schema change.
- **The API key never leaves the server.** It is read in that one module, sent in one header, and
  never returned by a read, put in an error message, written to an audit row or logged. **A checkout
  address and a portal address are treated the same way**: minted for one press, handed to the one
  administrator who pressed the button, never stored, never logged, never in an `ActivityLog` row.
  A portal link is single-use and short-lived at the provider, so it is minted fresh on every press.
- **THE CHECKOUT IS A REDIRECT, AND NO THIRD-PARTY JAVASCRIPT IS LOADED ANYWHERE.** `startUpgrade`
  asks the provider to create a checkout server-side and hands back the address; the browser makes
  an ordinary top-level navigation to it. **The Content-Security-Policy in `next.config.ts` needs
  nothing added for this** — `script-src`, `frame-src` (still `'none'`) and `connect-src` are all
  untouched, because no CSP directive governs navigating away to another site. The overlay
  alternative, and the CSP entries it would cost, is written up in GO-LIVE section 8 for activation
  day; it is deliberately not built.
  - The address the provider returns is **checked to be a Paddle-hosted one** before anybody is sent
    there. If it is not — which is what a live account without hosted-checkout approval looks like —
    the administrator is refused in plain English rather than dropped on a page that would need
    Paddle's JavaScript.
- **THE WEBHOOK'S ORDER OF OPERATIONS IS THE SECURITY**, and it never changes
  (`processBillingWebhook` in `src/server/services/billing.ts`, behind `POST /api/billing/webhook`):
  1. **Configured?** No secret means nothing to verify against: 503, and nothing is touched.
  2. **Signature, over the RAW body, before anything is parsed and before any database read.**
     HMAC-SHA256 of `` `${ts}:${rawBody}` `` against the `h1` in `Paddle-Signature`, compared in
     constant time, then a timestamp inside five minutes. The route reads `request.text()` and
     nothing re-serialises anything — re-serialised JSON is different bytes and a different
     signature. **A request that fails this leaves no row in any table**, which is what the test
     asserts rather than trusting the reading order.
  3. **Idempotency.** The event's own id goes into `BillingEvent` **inside the same transaction as
     the plan change**. `@@unique([provider, eventId])` IS the replay rule: the provider retries
     until it is acknowledged, and a second delivery loses the race, rolls back and is answered 200.
  4. **The company** comes from `custom_data`, and one we do not recognise is **recorded and
     answered 200** — never 404, which would turn the endpoint into a way of asking whether a
     company id is real. The same status, the same body, for a real company and an invented one.
  5. **The plan moves**, and the move is audited in the same transaction.
  Anything unexpected throws, the route answers 500, and the provider retries — which is exactly
  what the idempotency key is for. While dormant the 503s are retried and eventually marked failed
  at the provider, which is the honest outcome: nothing is set up here.
- **A DELIVERY THAT OVERTOOK A NEWER ONE CHANGES NOTHING.** Webhooks do not arrive in order, and a
  delayed `subscription.updated: active` landing after a cancellation would put a cancelled company
  back on Pro and leave it there. So every event carries the provider's own `occurred_at` into
  `BillingEvent.occurredAt`, and one stamped earlier than the newest thing that company has already
  been told about is **recorded and acted on in no other way** — the delivery history is still the
  record that it arrived.
  - **The comparison is provider clock against provider clock, and it has to be.** `processedAt` is
    OUR clock — when the delivery reached us — so comparing an event's `occurred_at` against it
    would throw away a perfectly good event whenever a company changed something twice in quick
    succession: the second event genuinely happened before the first one finished arriving. That is
    why the column exists at all rather than reusing the one already there.
  - **Undatable events are never reordered.** A payload with no `occurred_at`, or a company with no
    dated event yet, behaves exactly as it did before the rule existed. The check runs inside the
    same transaction as the claim and ignores the row it just wrote.
  - **"Is there a payment problem right now?" is answered by the same clock.** `providerStatusFor()`
    picks the newest of the payment-signal events (`transaction.payment_failed`,
    `transaction.completed`, `subscription.activated`) by `occurredAt`, nulls last, falling back to
    `processedAt` only among rows that carry no provider timestamp. Ordering by arrival would let a
    delayed failure that happened BEFORE a successful payment land afterwards and show an
    administrator a warning that was already out of date — the plan half and the payment half of
    this page must agree about what "newest" means.
- **What each event means** is a list in the one module: `subscription.activated` /
  `subscription.created` → PRO; `subscription.canceled` / `expired` / `paused` → FREE;
  `subscription.updated` reconciles on the status it carries (`active`/`trialing` → PRO,
  `canceled`/`expired`/`paused` → FREE); **`past_due` and `transaction.payment_failed` move
  nothing** — the provider is still trying and the company keeps Pro through the dunning. An event
  type this build does not recognise is recorded and changes nothing.
- **The `BillingEvent` row is the record that a delivery ARRIVED; the `ActivityLog` row
  (`BILLING_PLAN_CHANGED`) is the record that the company MOVED.** A webhook that changes nothing
  writes only the first — the same reasoning that keeps a limit refusal out of the audit trail.
  The audit row carries the old plan, the new plan and the provider's event id and **nothing from
  the payload**, and it is the one row in this app written with **no actor**: nobody here pressed
  anything. `startUpgrade` and `openBillingPortal` write `BILLING_CHECKOUT_STARTED` and
  `BILLING_PORTAL_OPENED`, both without any address.
- **WHAT IS DELIBERATELY NOT STORED.** No card, no token, no API key, no price, no invoice, no
  amount, no renewal date, no subscription status column and no "past due" flag. The three columns
  the plan migration added — `plan`, `billingCustomerId`, `billingSubscriptionId` — are the whole
  footprint, and the two ids are identifiers at the provider and nothing more. They are **kept after
  a cancellation** on purpose: that is how "Manage billing" still works and how a resubscription is
  recognised as the same customer.
  - Which means **the screen cannot honestly show a renewal date, and does not**. It says the
    provider holds the next payment date, the invoices and the card, and points at Manage billing.
  - **"A payment did not go through" is derived, not stored**: the newest `BillingEvent` for that
    company among the payment-signal events, exactly as OVERDUE and a locked phase are derived. It
    is only ever as good as the last webhook that arrived, and the copy says nothing more than that.
  - **A cancelled-but-still-inside-the-paid-period state is not modelled**, because nothing we store
    could know the period end. A cancellation drops the company to FREE when the webhook says so.
- **The Billing page stays a server component**; the only client code on it is
  `admin-billing-actions.tsx` — the two buttons and the strip shown on returning from checkout. That
  strip is honest about the lag: the plan flip arrives by webhook a moment after the browser does,
  so while the company still reads FREE it says "payment received, waiting for the final
  confirmation", asks the page to re-render itself every five seconds (the page is already a server
  read, so refreshing it keeps one source of truth rather than adding a second), and after two
  minutes stops and softens the wording. **It never says "you're on Pro" before the database does.**
  A cancelled or abandoned checkout shows nothing at all.

**Any change touching this area adds or extends a test in
`src/server/__tests__/billing-provider.service.test.ts` in the same change** — `global.fetch` is
stubbed and every webhook body is crafted and signed with a test secret, so no test ever reaches a
real payment provider — and the tenant half in `org-isolation.service.test.ts`, which proves a
verified webhook only ever moves the company its payload names.

## Ask Tielora and AI briefs

> The model reads what the server hands it and writes words. It has no tools, no database and no
> say in what it is shown. The guarantee is what is SENT, never what the model says.

- **ONE FILE HOLDS EVERYTHING ABOUT THE PROVIDER: `src/server/services/ai.ts`**, the way `paddle.ts`
  holds everything about Paddle. It reads `ANTHROPIC_API_KEY`, pins the ONE model (id, input price
  and output price per million tokens, and the output and size ceilings are constants there and
  nowhere else), builds the prompt, makes the call through the official `@anthropic-ai/sdk`, and
  reads the reply. No other file reads the key, names a model or a price, or parses a provider reply.
  Changing the pinned model re-prices that month's stored tokens, because dollars are worked out at
  read time; that is accepted.
- **Dormant until the key is set** (house rule 11). Unset: nothing is drawn anywhere, the route
  answers "Ask Tielora is not set up.", the digests are untouched, `/api/health` says `"ai":
  "dormant"`. **Per deployment AND per company**: the key is the deployment's half, and each
  company's administrator must also switch on **Ask Tielora** and/or **AI-written briefs** in Admin
  → Integrations (`Organization.aiAssistant`, `aiBriefs`, both off for every company, switching on
  asks for confirmation because it sends project information to Anthropic). The key never leaves
  `ai.ts`: never returned by a read, put in an error, written to an audit row or logged. A failure
  is logged with the organisation id, a kind word and an HTTP status only — never the prompt, never
  the provider's reply.
- **A contractor (EXTERNAL) sees nothing** (THE EXTERNAL RULE). Whether a page draws the panel is
  decided on the SERVER when the page is built (`askTieloraAvailable` and `askTieloraProjects` in
  `src/server/services/ai-panel.ts`: internal role first, then the permission, then the key, then
  the company's switch; the dashboard also needs at least one project) and handed to the screen as
  one yes/no or a list. A contractor's page is built without it: not hidden with styling. The route
  answers a contractor "not found" before anything else is looked at, so they learn nothing about
  whether AI exists. `ASK_ASSISTANT` is internal roles only and is not one of a contractor's four
  actions.
- **What the model sees** (THE TENANT RULE): only facts loaded through the existing scoped loaders
  with the signed-in person's own `ActorContext` — `projectBrief` for one project, `projectsVisibleTo`
  plus `orgDigest` narrowed with `onlyProjectIds` for "all my projects". Titles, codes, dates,
  percentages and counts. **No people's names or emails, no comments, no document names.** The
  project comes from the request, never from the model. A project that is another company's, one
  the person is not on, or one that does not exist is the identical sentence "I can't find that
  project.", with no provider call, no spend and no audit row.
- **Prompt-injection guard.** Instructions live in the system message; the facts sit in a separate
  fenced data block with a fresh random boundary marker per request, every value quoted, and any
  fence or marker inside a value neutralised. The system message calls the data untrusted. The model
  has **no tools**, so a fully "convinced" model can only change the words of one answer to one
  person, and the panel prints plain text only (no links, images or markdown). Model text bound for
  a chat channel goes through `slackEscape` / `teamsEscape`. The tests check what is sent and what
  the server does, not whether the model obeys.
- **The spending cap.** `aiMonthlyUsd` per plan in `plan-limits.ts` (never `null`; FREE $2, PRO $25).
  **Checked BEFORE each call**: refuse when this month's spend plus the worst case of this one
  request would pass the cap. **Recorded AFTER**, in one atomic increment on the company's
  `AiUsage` row for the month (in the same transaction as the audit row for a question). **Stated
  limits:** two questions in flight in the same second can each pass the check, so a company can
  overshoot by a few requests' worth, which the rate limits bound to cents; and cost is worked out
  from tokens at the pinned model's current prices. Reads are never blocked, only new AI calls. The
  month resets by itself (a new key is a new row). The owner's spend limit in the Anthropic console
  is the second fence.
- **Audit.** A question writes ONE `AI_QUESTION_ASKED` row — who, when, project or dashboard, how
  many projects, outcome, token counts — **with no question text and no answer, and no project id**
  (so it never appears in a project's activity feed). The audit trail can never be edited or
  deleted, so putting a typed question in it would build the permanent personal-data store the
  privacy page says does not exist. Switching a setting writes `AI_SETTINGS_CHANGED`. Refusals
  ("I can't find that project", the cap, "not set up", a 429, a contractor's not-found) write
  nothing. **A digest summary writes no audit row**: it is the fourth entry in the digest's "writes
  nothing" list (see "Chat delivery"); its spend is in `AiUsage`.
- **AI-written briefs.** With the key set, the company's switch on and inside the allowance, the
  company-wide digest opens with a labelled two or three sentence summary above the unchanged
  computed lines. Anything else (off, dormant, capped, provider error, slower than 15 seconds)
  sends the digest exactly as it is today: no error line, no "unavailable" note. No retry. At most
  one call per company per day or week, because the existing sent stamps still hold. Never in a
  contractor's message, a "Your day" brief or a notice email.
  The summary rides only the company-wide chat digest, because no company-wide email digest exists;
  the per-person weekly emails carry none.
- **The refusal fallback is an opt-in the pinned model takes** (`server-side-fallback-2026-07-01`).
  Cost is recorded from the usage the API returns, and a fallback model's price may differ from the
  pinned constants, so the in-app cap is approximate in that case and the owner's Anthropic console
  spend limit is the second fence.
- **Rate limits** (house rule 10): asking is 5 a minute and 60 an hour per person and 300 a day per
  company (keyed on the session's company, never the request), all 429 with `Retry-After`;
  switching the two settings is 10 a minute per person. One answer at a time, never streamed, never
  saved; a question is at most 500 characters, an answer about 150 words.
- **The screens** (`src/components/ai/`): `ask-tielora-panel.tsx` (bottom sheet under 1024px, a
  non-dimming side panel above), `ask-tielora-entry.tsx` (the project header button and the
  dashboard launcher card), `admin-ai-card.tsx` on Integrations and the "AI this month" meter on
  Billing. Every refusal sentence is the server's, shown as it arrives and never re-worded.
- **Privacy and terms** name Anthropic as a sub-processor and say what is and is not sent. Anything
  about Anthropic's own retention or training is to be confirmed by the owner against Anthropic's
  current commercial terms before launch (`docs/GO-LIVE.md`); the pages claim nothing more than that
  it handles the text to produce the answer under its commercial terms.

**Any change touching this area adds or extends a test in `src/server/__tests__/ai.service.test.ts`
— and in `org-isolation.service.test.ts` and `external-scoping.service.test.ts` for the tenant and
external halves. Tests never reach Anthropic: `global.fetch` is mocked and the key is stubbed.**

## The public pages (the front door)

> Six addresses can be opened without a session — `/`, `/pricing`, `/privacy`, `/terms`, `/login`,
> `/signup` — and that list lives in ONE place. Everything else in this app needs a session.

- **One shell, `src/app/(public)/layout.tsx`**: the white top nav (the same `h-14` bar the signed-in
  `Topbar` is, so the brand does not jump when somebody signs in) and the quiet three-group footer.
  A route group adds nothing to a URL, so **`/privacy` and `/terms` did not move when their files
  did** — that is asserted in `src/app/__tests__/public-routes.test.ts`. Their copy is unchanged;
  the frame both had a copy of is now `src/components/public/legal-page.tsx`, and their "Back to
  Tielora" link points at `/` instead of `/dashboard`, which used to send a visitor with no account
  straight into a sign-in wall.
- **The signed-in redirect is the landing page's first act**, inherited byte-for-byte from the old
  `src/app/page.tsx`: `getSessionUser()` → `redirect(homePathFor(user.role))`. An engineer who
  already uses Tielora never sees the pitch for it, and a contractor still lands on My tasks.
  Signed out is the only state that renders the marketing page. Pinned in
  `src/app/__tests__/public-pages.test.tsx`.
- **Server components, and ONE exception in the whole public tree**: the phone menu
  (`public-mobile-nav.tsx`, the same mechanics `MobileNav` uses). A CTA is a `<Link>` in a
  button's clothes (`link-button.tsx`) rather than the client `Button`, so these pages ship
  practically no JavaScript. The five feature vignettes are decorative markup — no props, no data, no image
  files, brand and status tokens only, never a screenshot.
- **`PRO_PRICE` lives in `src/lib/plan-limits.ts`** with the limits, not in a component. Admin →
  Billing, `/pricing` and the landing page's pricing teaser all import that one constant — now the
  owner's real, approved price rather than a placeholder. The teaser shows the price and nothing else (a plan name,
  `$0` for Free, and a link onwards); **every allowance on `/pricing` is a live read of `PLANS`**
  through `limitAmount` / `formatBytes`, with no number typed out. The test changes a limit and
  asserts the page changes with it.
- **`PUBLIC_ROUTES` and the site's own address are `src/lib/site.ts`**, read by `src/app/robots.ts`,
  `src/app/sitemap.ts` and the root layout's `metadataBase`. The sitemap lists those six and nothing
  else; adding a page to it is a deliberate edit, not a side effect. `siteUrl()` is `APP_BASE_URL`
  when it is usable and `http://localhost:3000` when it is not — it deliberately does not reuse
  `appBaseUrl()` from the chat service, which would drag Prisma into `/robots.txt`.
- **Two image files are optional and are not in the repository**: `public/landing-hero.webp` (the
  hero) and `public/og.png` (the social preview). **The hero's existence is decided on the SERVER**
  — one `existsSync` per render in `src/app/(public)/page.tsx` — and the `<Image>` is rendered only
  when the file is really there. An `<Image>` for a missing file still asks for it, still takes a
  400 back from the image optimiser and still logs errors in a visitor's console; asking the disk
  costs a `stat` and asks the honest question. Without the file the hero is the `AuthSplit` ink
  gradient, words still white and legible; a missing OG image simply shows no preview thumbnail.
  See `docs/GO-LIVE.md`, first-deploy checks.

## Verify recipe (run in this order, all must pass)

```
npm ci
npx prisma generate
DATABASE_URL="$DATABASE_URL_TEST" npx prisma migrate deploy
npm run seed
npm run seed:check
npm run lint
npx tsc --noEmit
npm test
npm run build
```

`npm run verify` chains the middle steps against the current `DATABASE_URL`.

After any migration, check the trigram indexes really did survive on **both** databases:

```
psql "$DATABASE_URL"      -c "SELECT indexname FROM pg_indexes WHERE indexname LIKE '%trgm%';"
psql "$DATABASE_URL_TEST" -c "SELECT indexname FROM pg_indexes WHERE indexname LIKE '%trgm%';"
```

Five rows each: Project_name, MainTask_title, DisciplineTask_title, Document_title, User_name.

About the two seed steps:

- `npm run seed` is safe to run again and again. It refreshes the disciplines and the demo people,
  then stops if the demo project `SUR-EXP` is already there. `SEED_RESET=1 npm run seed` rebuilds that
  demo project from scratch — development data only, never against real data.
- `npm run seed:check` proves the seeded data still obeys the golden rule: the design review sits at
  60% and in progress, the inspection close-out at 100% and complete, the vendor review is overdue by
  derivation, the HAZOP override is recorded with who, why and when, and the project has a real audit
  trail. It also proves the wall between companies: a Meridian administrator does not see Northbay
  Construction's project, opening it directly answers "not found", and Northbay's administrator sees
  only their own project. It fails loudly if any of that drifts.
- A database seeded before the contractors, noticeboard and Northbay existed needs one
  `SEED_RESET=1 npm run seed` to get them; a plain re-run leaves the old demo project as it is.
- The service tests (`npm test`) run against `DATABASE_URL_TEST` and empty it between tests, so they
  never touch the seeded development data.

**It also runs by itself, twice over.**

- **Before every push (on your computer).** A Husky hook at `.husky/pre-push`, wired up by
  `npm install` through the `prepare` script, runs `npm run verify` before anything leaves for
  GitHub, and refuses the push if any step fails. It first checks that Postgres is running
  (`pg_isready`) and stops with a plain message if it is not. `git push --no-verify` skips the
  hook — for emergencies only (a docs-only or revert push), never to get a real change past a red step.
- **On GitHub (CI).** `.github/workflows/verify.yml` runs on every pull request and every push to
  `main`: `npm ci`, a throwaway Postgres 16 with `nexus` and `nexus_test`, `npx prisma migrate deploy`
  on both, the trigram-index check above, `seed`, `seed:check`, lint, type check, `npm test` and the
  build. The session secret is generated fresh each run; no real key is ever involved. The repo is
  private, so these runs use GitHub's free monthly allowance of Actions minutes for private repos.

## Review priorities for `code-reviewer`

1. **Tenant leaks** — a query with no organisation filter, an `assertCan` given the actor's own
   `orgId` instead of the target row's, a loader that finds a row before checking whose it is, a
   listing that bypasses the helpers in `src/lib/db.ts`.
2. **Golden-rule violations** — a status or progress value written by hand, a completion that skips a
   mandatory document or open dependency, an override without a recorded reason, an updated or
   deleted `DocumentVersion` / `ActivityLog` row.
3. **External leaks** — a listing, loader or raw query reached by an `EXTERNAL` that is not narrowed
   by `externalTaskScope(actor)` (or an equivalent filter), and any refusal that answers "forbidden"
   where the external rule says "not found".
4. **Missing server-side authorisation or scoping** — a route without `assertCan`, a query that is
   not limited to the signed-in person's projects.
5. **Unvalidated input** — a body, query or form read without a zod parse; an upload trusted by name.
6. **Audit-log gaps** — a mutation that does not append an `ActivityLog` row in the same transaction.
7. **Conventions drift** — redefined DTO types, raw `findMany` in a listing, `console.log`, new hex
   colours, a schema change after Milestone 1.

## Notes

- **The briefs are computed, never stored** (`src/server/services/briefs.ts`). Two derivations are
  worth naming, because both replace a column somebody might otherwise be tempted to add:
  - **When a main task finished.** `MainTask` has no `completedAt` and must not gain one — the
    golden rule already says its status is the truth of its discipline tasks, so the moment it
    finished is the moment the LAST of them finished (`DisciplineTask.completedAt`), or the moment
    an authorised override was recorded (`MainTask.overriddenAt`). That is what "seven days ago"
    on the project brief is worked out from; a completion whose moment cannot be recovered counts
    as old, so progress is never overstated. Two things keep that comparison honest: only main
    tasks that **existed** seven days ago are in either number (`totalThen`), so adding work cannot
    make progress appear to fall; and work **reopened inside the week** counts as complete then,
    because it was — finishing it again is not fresh progress. The one case this understates is work
    finished for the first time inside the week and then reopened and finished again, which is the
    conservative direction.
  - **When a task became newly unblocked.** Derived from state that is already there: every live
    predecessor is complete and the most recent of those completions is inside the last 24 hours,
    or the task's phase is open now and its gate opened inside that window (the last main task
    before it finishing, or the phase override's own timestamp) **and nothing else is holding the
    task** — a gate opening frees nothing while a live predecessor is still open, and the app would
    refuse the work anyway. Nothing records "unblocked" and nothing needs to.
  - **Every digest number is counted in the database**, never off a capped scan: a cap with no
    ordering lets Postgres return whichever rows it likes, and a project with plenty of late work
    could have posted "0 overdue". Only the number of project LINES is capped, and the card says how
    many were left out.
- `disciplineSummary[].requiredDocsTotal` / `requiredDocsSatisfied` count **mandatory** required
  documents only, so the "1/2 documents" hint on a discipline row always says the same thing as the
  completion gate. They are filled by two grouped queries per read (`requiredDocCountsFor()` in
  `src/server/services/tasks.ts`) — never one query per row.

### Round-one fixes after browser testing (October 2026)

- **Background work is bundled for Node only.** `src/instrumentation.ts` checks
  `NEXT_RUNTIME === "nodejs"` in the positive form and imports `src/instrumentation-node.ts`
  behind it; the sweep (and so `db.ts`, which needs Node's `fs`) is never followed by the edge build.
- **A contractor has no Admin area.** `src/app/(app)/admin/layout.tsx` turns every Admin page into
  the ordinary not-found page for them, and the Admin routes call
  `guardRead(scope, { hiddenFromContractors: true })`, which answers 404 (never 403).
- **Pages that name a record by id** (`/projects/[id]`, `/tasks/[id]`, `/discipline-tasks/[id]`)
  ask `src/server/page-guards.ts` first: not found, another company's, or not yours is the same
  not-found page; any other failure still reaches the error screen.
- **One "blocked" rule** (`src/server/services/blocked.ts`): effective status BLOCKED, main and
  discipline tasks both, live rows only. Dashboard tile, Brief, report, daily and weekly briefs use it.
- **A report is dated the viewer's own day.** The download carries the browser's time zone (`tz`);
  the cover date, footer and file name read in it; deadlines stay UTC days.
- **A second "Submit for sign-off" is refused** in plain words, and the screen shows only the
  reviewer's actions (Confirm and complete / Send back) while a task is AWAITING_REVIEW.

### Round-two fixes after browser testing (November 2026)

- **A contractor's refusal is "not found" by construction.** `assertCan` builds its refusal with
  `forbidden(actor, action)` in `src/lib/permissions.ts`: for an EXTERNAL it is a `ForbiddenError`
  flagged `hidden`, worded "We could not find that." and answered **404** by `statusFor()`. Any
  service that refuses a person by hand calls `forbidden(actor, …)`, never `new ForbiddenError`.
  Colleagues keep their plain "You do not have permission" wording and 403.
- **A section a contractor does not have is gated in its LAYOUT** (`hideFromContractors()` in
  `page-guards.ts`): Admin and Messages. A not-found raised by a page under `loading.tsx` arrives
  after the stream has started and is sent as 200.
- **Contractors carry a discipline.** `src/lib/discipline-rules.ts` is the one rule for the form and
  `createUser`/`updateUser`: leads, engineers and contractors need one. A contractor saved before
  the rule may still be saved without one; nobody new, nobody becoming a contractor and nobody
  having theirs cleared may. Team → Add member links an administrator to `/admin/users?edit=<id>`.
- **A contractor is never a main task's owner or a discipline's lead** (`assertOnProject` in
  tasks.ts, `upsertProjectDiscipline`). One set before the rule survives a re-save unchanged. The
  pickers leave them out, and @-mentions offer a contractor only on the discipline task assigned to
  them (the only place `notifiableRecipients()` would tell them).
- **An identical file is asked about, never dropped.** The upload route compares the file's SHA-256
  with the document's current revision before `storeFile()`; a match answers 409 with
  `IDENTICAL_REVISION_CODE` and saves nothing, and the dialog's "Upload anyway" sends it again with
  `allowIdentical`, which files it as the next revision as always.
- **A dialog takes focus once, when it opens — never again.** `Modal` (and the version history
  slide-over) keep the latest `onClose` in a ref and move focus only in an effect keyed on `open`.
  Listing `onClose` in that effect re-ran it on every keystroke, because most dialogs hand in a fresh
  close handler each render, and typing lost the cursor after the first letter. Any new dialog or
  panel that moves focus follows the same shape; `src/components/__tests__/dialog-typing-focus.test.tsx`
  renders the real New project dialog, the Send back note and the version history panel in jsdom
  (that file only — it opts in with `// @vitest-environment jsdom`; the rest of the suite stays in
  plain Node), types key by key with user-event, and refuses a focus-moving effect that depends on an
  `on…` callback.
- **Closing a dialog hands focus back to what opened it.** `Modal` and the version history panel note
  the focused element when they open (`rememberOpener()`) and return focus to it when they close
  (`returnFocusTo()`, both in `modal.tsx`) — unless it has left the page or focus was already moved
  somewhere on purpose. This lives in the same open-keyed effect, so it cannot bring the typing fault
  back.
- **A cancelled dialog forgets what was typed.** Send back, Mark as blocked, Reopen, Add phase and
  New main task clear their text (and any refusal shown) on Cancel, Escape or the close button. New
  project keeps its deliberate "Discard this new project?" check when something has been typed, and
  starts empty again after Discard.
  So do Override status, Add a discipline task, Add a member (Team tab) and New user; Edit project
  and Edit task details go back to the saved values. A dialog whose state lives in its parent gets a
  `cancel()` that resets it, wired to both `onClose` and the Cancel button.
- **A dialog opened from a "⋯" menu returns focus to that menu's button.** The pressed menu item is
  gone before the dialog opens, so there is no opener to remember; the row passes its "Options for…"
  button as `returnFocusRef` to `Modal` (comments: Delete; noticeboard posts: Edit, Delete).
- **Escape inside a box that uses it is not the dialog's.** The people search (`UserPicker`) closes
  and clears its list on the first Escape and marks the key handled; `Modal` ignores an Escape whose
  default was prevented, so only the second Escape closes (or asks to discard) the dialog.
- **New project's people step:** one × per row (the picker's own × is switched off with
  `clearable={false}`), named "Remove <name> from this project". "A project needs at least one
  project manager." is grey help text until the team list is changed, red after.
- **A sign-off refusal is shown inside the open Send back dialog**, not on the panel behind it.
- **Authenticator codes are digits only** (`OneTimeCodeInput` in `src/components/ui`): sign-in, the
  Teams sign-in and the two-factor card. Letters are refused as typed with a plain note; spaces and
  dashes in a pasted "123 456" are dropped quietly.
- **The demo's one sign-off sits in the open FEED phase** ("Prepare Package A for Final Approval"
  moved there from Detail design), so Confirm and Send back work without a gate override. A database
  seeded before this keeps the old placement until its next `SEED_RESET=1 npm run seed`.
  The real-browser check types one key at a time (Playwright `keyboard.type` with a delay, never
  `fill`, which hides this fault) into every box in every dialog, on a laptop and a phone size.
- **Keyboard focus cannot leave an open dialog.** `trapFocus()` in `modal.tsx` (used by `Modal` and
  the version history panel, from the same open-keyed effect) makes every sibling of the dialog and
  of each element it sits in `inert` + `aria-hidden` until it closes — live regions (the toasts) are
  left audible — and turns Tab on the last stop into the first, Shift+Tab on the first into the
  last, and a Tab pressed while focus sits on the page into the dialog. It acts on Tab only, so it
  can never take the cursor out of a box while someone types. A dialog opened from inside another
  hands the page back to the outer one when it closes. A dialog that swaps its content (New
  project's steps) moves focus to the new step's heading itself; `initialFocusRef` on `Modal` starts
  a "Delete …?" check on its Cancel button.
- **A refusal shown only under a field is heard.** `Field` ties its help or error line to the box
  (`aria-describedby`), marks the box `aria-invalid` on an error, announces the error
  (`role="alert"`), and keeps the line outside the label so it is not read twice. `useAction` moves
  focus to the first invalid box in the dialog, form or card the request was sent from.
- **Focus after a destructive check is moved by the Modal, after it has closed.** While a dialog is
  open the page behind is inert and refuses focus, so a "move to the neighbour" made from the
  dialog's own button lands on nothing (focus fell to the top of the page after deleting a
  comment). A check whose row is about to go sets `focusAfterCloseRef` on `Modal` just before
  closing; the Modal runs it once the page is live again, keeps the element it found while it is on
  the page, and retries for up to two seconds while it is still greyed out (`focusWhenReady`).
  `neighbourOf()` finds the next match after the row, else the one before; `firstStopOnceRedrawn()`
  waits for a card that is redrawn (a removed connection, two-factor turned off). Used by Delete
  comment, Delete post, Remove member, Remove dependency, Delete phase, Delete document, Deactivate
  user, Turn off their two-factor, Remove chat connection, the two Microsoft switch-offs and Turn off
  two-factor. A refusal under a field goes as soon as that field changes (`clearFieldError` from
  `useAction`, called in the box's change handler). "+ Add person" puts the cursor in the new row's
  search, and the people list closes once focus leaves it.
- **Picking a person keeps focus in the flow.** `UserPicker` swaps its search for the picked person
  (and back again when they are cleared), so the element that had focus is gone either way. It moves
  focus to the picked person (a `tabIndex={-1}` group named "<label>: <name>", so the next Tab goes
  on to the next box) or back into the search, from an effect keyed on that choice alone.
- **A refusal goes to the step that shows its field.** `useAction`'s `onRefused` hears the fields a
  refusal names before the screen redraws with them; New project uses it to go back to step 1 when a
  taken code (or name) is refused from step 3, says it once under the box (`shownOnFields`), and the
  usual first-invalid-box focus lands on Code. Editing the code clears that line and any banner that
  came with it (`clearError`).
- **Removing a chat connection lands on the card's address box** — the one box there both before
  and after the card redraws — instead of waiting for the redraw, which gave up after two seconds
  when a removal came just after a save.
- **Saving a chat address lands on the same address box.** The box empties and its button greys out
  on success, so `AddressForm` moves focus back to the box (the next Tab is the first switch). The
  box and its button are one `<form>`: Enter in the box saves, and `submit()` sends nothing while a
  save is on its way or the box is empty, so Enter pressed twice is still one save.
- **A dialog with a first box opens in it.** `initialFocusRef` on `Modal` points at New project's
  Name box and Add a member's Person search (`UserPicker` takes `searchRef` for this), so the first
  Tab goes on to the next box instead of Close. A dialog with no box keeps focus on itself.
- **A greyed-out Next says what it is waiting for.** New project's step 1 marks both dates
  `required` and lists what is missing beside Next ("Add a start date and a deadline to continue."),
  tied to the button with `aria-describedby`, the way Create project does on step 3.
- **A row's action button names its row.** Admin → Disciplines' Edit is "Edit <discipline>" to a
  screen reader, on the phone cards and the desktop table.
- **"Add a member" adds someone new, never changes somebody already there.** The Team tab's dialog
  calls `addMember`, which refuses a person already on the project ("Already on this project —
  change their role from the Members list.", under the Person box) and leaves their row untouched —
  so neither the screen nor a crafted request can move an engineer to another discipline or turn a
  project manager into an engineer. It writes with `create`, so two adds at once leave one row. A
  role or discipline changes only from the Members list (`upsertMember`). The people search still
  finds current members, marked "Already on this project" and greyed out (`UserPicker`'s
  `unavailable`), so a search for them never says "No one matches".
- **"User created" shows the password that was saved, never the form's.** New user fixes the
  password at the press of Create user and the panel shows exactly that one. Closing the dialog
  makes a fresh password for the next form, and a save can still be finishing then (Escape
  mid-save, "+ New user" again): the panel used to read the box and so showed the new form's
  password for the person just saved. `new-user-created-password.test.tsx` holds the save open,
  closes, reopens and checks the panel. A save that finishes after the form was closed and NOT
  reopened opens the panel by itself (`onOpen` from the Users page) — otherwise the person was
  saved with a password nobody ever saw; the same test file covers that too.
- **A table too wide for a tablet keeps its cards longer.** `PhoneCardList` and `DesktopTable` take
  `cardsBelow="lg"` (give both the same value); the project Documents tab uses it for its
  seven-column table. `DesktopTable` is `relative`, so a visually hidden file input inside it can no
  longer escape the sideways scroll and widen the whole page.

### Small fixes after the overnight test (December 2026)

- **A project manager may also hold a discipline — optional, never required.** The wizard's people
  step, the Team tab's Members list and "Add a member" no longer grey out a project manager's
  Discipline box; leaving it empty is still valid everywhere. The server always allowed it. A project
  manager who holds a discipline appears in that discipline's people count and "Lead" list on the
  Team tab, can be assigned its discipline tasks, and sees them in My tasks like anyone else. Like
  anyone else in that discipline, they also see its department noticeboard and receive its
  whole-department @-mentions on that project — always inside their own company only. Their
  permissions are unchanged (`permissions.test.ts`, `pm-discipline.service.test.ts`). Unticking a
  discipline on New project's step 2 clears it from every person's row on step 3 (a contractor's
  row keeps their account's discipline and its own "tick it again" note). The clearing happens
  when the person LEAVES step 2, so unticking and ticking again there keeps everyone's pick, and
  a row still naming a discipline the project does not run counts as unfinished (`teamRowProblem()`:
  grey Create project with a reason); the value is never quietly dropped, and the server's own
  refusal stays the last line of defence.
- **The people search (`UserPicker`) opens its list only on typing, a click or the down arrow** —
  not merely on focus. "Add a member" opens with the cursor in it and no list, so one Escape
  closes the dialog; with a list visibly open, the first Escape closes just the list.
- **Add a discipline task's Title** (pre-filled "<Discipline> — <main task title>") gets the live
  counter, "Discipline task titles can be up to 200 characters. This one is N.", a grey Add with
  "Shorten the title to continue." and the steady announcement (`disciplineTaskTitleTooLong()`).
- **New main task is never a silent dead end.** With nobody in any discipline it says so as it
  opens, with an "Open the Team tab" button (the project page holds the selected tab — `Tabs` takes
  `activeId` — so the dialog can switch it). A greyed-out "Create main task" always lists what is
  missing beside it, tied to the button with `aria-describedby`. New project's people step says a
  creator alone can carry on, and how to make main tasks possible.
- **Project name and code limits live once, in `zod-schemas.ts`** (`PROJECT_NAME_MAX`,
  `PROJECT_CODE_MIN`/`MAX`, `projectNameTooLong()`, `projectCodeOutOfRange()`); New project and Edit
  project read them, so screen and server cannot drift. Name shows a live "37 / 200" counter
  (`counter` on `Field`); nothing typed is cut off. Because that sentence carries the live length,
  `Field`'s `errorAnnouncement` gives a screen reader a steady sentence once instead of re-reading
  the line on every key; every other form's error still announces itself as before.
- **A main task title must still fit with each discipline's name in front.** New main task titles
  each discipline task "<Discipline> — <title>" (`disciplineTaskTitleFor()`), and each must fit
  `SHORT_TEXT_MAX`. `mainTaskTitleTooLongFor()` checks it against the longest ticked discipline as
  the person types: the line under Title says how long the title can be, and "Create main task"
  stays grey with "Shorten the title to continue." A server refusal on a `disciplineTasks.N.title`
  is shown under Title in plain words rather than as the generic failure, and greys the button
  until the title changes; the general banner is left out only when the title was the sole problem.
- **Long unbroken names wrap, never push sideways.** A project name, task title or discipline name
  can be 200 characters with no spaces. Wherever one is shown in a flex row it carries `min-w-0`
  plus `break-words [overflow-wrap:anywhere]`: the shared `Modal` title (its Close button stays on
  screen), `Breadcrumb`, the project, main-task and discipline-task headings, toasts (also capped
  to the screen width), `Field` help and error lines, the project brief's task rows and New main
  task's discipline rows and title hint; on the task pages, the "Discipline progress" rows, the
  discipline name line and "Part of: <main task>", the required-documents list, the dependencies
  card and its dialogs, document group headings, the delete-document check and the activity lines.
  `CellText` and `PhoneCard` already wrapped. Every other `shortText` box answers "Keep this
  to 200 characters or fewer." instead of the checking library's stock wording.
