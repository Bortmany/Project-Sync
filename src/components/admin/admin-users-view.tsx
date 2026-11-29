// Admin → Users: the whole directory, deactivated people included, and the only way an account
// is ever created. A new password is shown once, here, and never anywhere else.

"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  adminResetTwoFactor,
  createUser,
  deactivateUser,
  resendInvite,
  updateUser,
} from "@/components/actions";
import { fieldError, useAction } from "@/components/hooks/use-action";
import { formatDate, formatDateUtc, toUtcDateInputValue } from "@/components/format";
import {
  Avatar,
  Badge,
  Button,
  CellText,
  CompanyBadge,
  DateInput,
  DesktopTable,
  DisciplineDot,
  EmptyState,
  ErrorBanner,
  Field,
  FilterChips,
  Input,
  Modal,
  PhoneCard,
  PhoneCardList,
  Select,
  hasActiveFilters,
  type ActiveFilters,
  type FocusAfterClose,
  type FilterDimension,
} from "@/components/ui";
import { isAccessExpired } from "@/lib/access-expiry";
import { disciplineHint, disciplineProblem, type DisciplineBefore } from "@/lib/discipline-rules";
import type { CreateUserModeName, DisciplineDTO, RoleName, UserDTO } from "@/lib/zod-schemas";

const ROLE_OPTIONS: { value: RoleName; label: string }[] = [
  { value: "ADMIN", label: "Admin" },
  { value: "PROJECT_MANAGER", label: "Project manager" },
  { value: "DISCIPLINE_LEAD", label: "Discipline lead" },
  { value: "ENGINEER", label: "Engineer" },
  { value: "EXTERNAL", label: "External contractor" },
];

const ROLE_LABEL: Record<RoleName, string> = {
  ADMIN: "Admin",
  PROJECT_MANAGER: "Project manager",
  DISCIPLINE_LEAD: "Discipline lead",
  ENGINEER: "Engineer",
  EXTERNAL: "External",
};


/** The one hint the access-end field carries, in both dialogs. */
const ACCESS_ENDS_HINT =
  "Optional. After this date they're locked out automatically — leave it blank for no expiry.";

/** A date typed into the form, ready for the server: blank means "no expiry". */
function accessEndsValue(role: RoleName, typed: string): Date | null {
  return role === "EXTERNAL" && typed ? new Date(typed) : null;
}

const PASSWORD_LENGTH = 16;
// No look-alike characters — this password gets read out or typed by hand.
const PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** A strong one-off password, made in the browser and shown to the admin once. */
function generatePassword(): string {
  const values = new Uint32Array(PASSWORD_LENGTH);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length]).join("");
}

function PasswordPanel({ password }: { password: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="space-y-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--page-bg)] p-3">
      <code className="block break-all font-mono text-sm text-[var(--brand-ink)]">{password}</code>
      <Button
        variant="secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(password).then(() => setCopied(true));
        }}
      >
        {copied ? "Copied" : "Copy password"}
      </Button>
      <p className="text-xs text-[var(--brand-gray)]">
        This is the only time it is shown. If it is lost, set a new one from Edit.
      </p>
    </div>
  );
}

function NewUserDialog({
  disciplines,
  inviteAvailable,
  open,
  onOpen,
  onClose,
}: {
  disciplines: DisciplineDTO[];
  /** True only when this deployment can actually send email. False renders today's dialog exactly. */
  inviteAvailable: boolean;
  open: boolean;
  /**
   * Opens the dialog again. A save that finishes after the admin closed the form (Escape mid-save)
   * still has to show its result: the password is shown once, here, and nowhere else.
   */
  onOpen: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const { run, pending, error, fieldErrors, reset, clearFieldError } = useAction();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RoleName>("ENGINEER");
  const [companyName, setCompanyName] = useState("");
  const [accessEnds, setAccessEnds] = useState("");
  const [disciplineId, setDisciplineId] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [password, setPassword] = useState(generatePassword);
  // "Set a password" is the default: it is today's behaviour, and the safer answer before anybody
  // has chosen. With email dormant it is the only path, and the choice is never shown.
  const [mode, setMode] = useState<CreateUserModeName>("PASSWORD");
  const [created, setCreated] = useState<UserDTO | null>(null);
  const [createdMode, setCreatedMode] = useState<CreateUserModeName>("PASSWORD");
  // The password that was actually SENT with the saved user, kept apart from the form's box. Closing
  // the dialog makes a fresh password for the next form, and a save can still be finishing then
  // (close mid-save, reopen "+ New user"): showing the box's value would hand the admin the new
  // form's password for the person just saved — one that never signs anybody in.
  const [createdPassword, setCreatedPassword] = useState("");

  // The same rule the server applies (src/lib/discipline-rules.ts): leads, engineers and contractors.
  const disciplineMissing = disciplineProblem(role, disciplineId) !== null;
  const needsCompany = role === "EXTERNAL";
  const inviting = inviteAvailable && mode === "INVITE";

  function close() {
    reset();
    setCreated(null);
    setCreatedPassword("");
    setName("");
    setEmail("");
    setRole("ENGINEER");
    setCompanyName("");
    setAccessEnds("");
    setDisciplineId("");
    setJobTitle("");
    setPassword(generatePassword());
    setMode("PASSWORD");
    onClose();
  }

  if (created) {
    // Two different endings. The invitation branch has no password panel at all, because there is
    // no password to share — that is the whole point of inviting somebody.
    return createdMode === "INVITE" ? (
      <Modal
        open={open}
        title="Invite sent"
        size="sm"
        onClose={close}
        footer={<Button onClick={close}>Done</Button>}
      >
        <div className="space-y-3">
          <p>
            Invite sent to{" "}
            <span className="font-semibold text-[var(--brand-ink)]">{created.email}</span>.
            They&apos;ll get an email with a link to set their own password. It expires in 7 days —
            if it lapses, open Edit and resend it.
          </p>
        </div>
      </Modal>
    ) : (
      <Modal
        open={open}
        title="User created"
        size="sm"
        onClose={close}
        footer={<Button onClick={close}>Done</Button>}
      >
        <div className="space-y-3">
          <p>Share these sign-in details with {created.name}:</p>
          <p className="text-sm font-semibold text-[var(--brand-ink)]">{created.email}</p>
          <PasswordPanel password={createdPassword} />
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      title="New user"
      onClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            loading={pending}
            disabled={
              !name.trim() ||
              !email.trim() ||
              disciplineMissing ||
              (needsCompany && !companyName.trim())
            }
            onClick={() => {
              // Fixed at the press: the panel shows what this request carried, whatever the form
              // holds by the time the answer comes back.
              const sentPassword = inviting ? "" : password;
              run(
                () =>
                  createUser({
                    name: name.trim(),
                    email: email.trim(),
                    // An invitation sends no password at all — there is none to send.
                    ...(inviting ? {} : { password: sentPassword }),
                    mode: inviting ? "INVITE" : "PASSWORD",
                    role,
                    disciplineId: disciplineId || null,
                    jobTitle: jobTitle.trim() || null,
                    companyName: companyName.trim() || null,
                    accessExpiresAt: accessEndsValue(role, accessEnds),
                  }),
                {
                  success: inviting ? "Invite sent." : "User created.",
                  failure: inviting
                    ? "Couldn't send this invite. Try again."
                    : "Couldn't create this user. Try again.",
                  // A duplicate email (and the like) is said once, under its field.
                  shownOnFields: [
                    "name",
                    "email",
                    "disciplineId",
                    ...(needsCompany ? ["companyName", "accessExpiresAt"] : []),
                  ],
                  onSuccess: (user) => {
                    setCreatedMode(inviting ? "INVITE" : "PASSWORD");
                    setCreatedPassword(sentPassword);
                    setCreated(user);
                    // Closed mid-save and not reopened: open it again on the result, or the person
                    // is saved with a password nobody ever sees.
                    onOpen();
                    router.refresh();
                  },
                },
              );
            }}
          >
            {inviting ? "Send invite" : "Create user"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message={error} /> : null}
        {inviteAvailable ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant={mode === "PASSWORD" ? "primary" : "secondary"}
              className="flex-1"
              onClick={() => setMode("PASSWORD")}
            >
              Set a password
            </Button>
            <Button
              variant={mode === "INVITE" ? "primary" : "secondary"}
              className="flex-1"
              onClick={() => setMode("INVITE")}
            >
              Email them an invite link
            </Button>
          </div>
        ) : null}
        <Field label="Name" error={fieldError(fieldErrors, "name")}>
          <Input
            value={name}
            onChange={(event) => {
              clearFieldError("name");
              setName(event.target.value);
            }}
          />
        </Field>
        <Field label="Email" error={fieldError(fieldErrors, "email")}>
          <Input
            type="email"
            value={email}
            placeholder="name@company.com"
            onChange={(event) => {
              clearFieldError("email");
              setEmail(event.target.value);
            }}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Role">
            <Select value={role} onChange={(event) => setRole(event.target.value as RoleName)}>
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Discipline"
            hint={disciplineHint(role)}
            error={fieldError(fieldErrors, "disciplineId")}
          >
            <Select
              value={disciplineId}
              onChange={(event) => {
                clearFieldError("disciplineId");
                setDisciplineId(event.target.value);
              }}
            >
              <option value="">No discipline</option>
              {disciplines.map((discipline) => (
                <option key={discipline.id} value={discipline.id}>
                  {discipline.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {needsCompany ? (
          <Field
            label="Company"
            hint="Shown beside their name everywhere, so everyone knows whose engineer they are."
            error={fieldError(fieldErrors, "companyName")}
          >
            <Input
              value={companyName}
              placeholder="e.g. Al Hassan Engineering"
              onChange={(event) => {
                clearFieldError("companyName");
                setCompanyName(event.target.value);
              }}
            />
          </Field>
        ) : null}
        {needsCompany ? (
          <Field
            label="Access ends"
            hint={ACCESS_ENDS_HINT}
            error={fieldError(fieldErrors, "accessExpiresAt")}
          >
            <DateInput
              value={accessEnds}
              onChange={(event) => {
                clearFieldError("accessExpiresAt");
                setAccessEnds(event.target.value);
              }}
            />
          </Field>
        ) : null}
        <Field label="Job title" hint="Optional — how the role reads on their profile.">
          <Input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} />
        </Field>
        {inviting ? null : (
          <Field
            label="First password"
            hint="Generated for you. Share it once, in person or by phone."
          >
            <div className="flex items-center gap-2">
              <Input value={password} readOnly className="font-mono" />
              <Button variant="secondary" onClick={() => setPassword(generatePassword())}>
                New one
              </Button>
            </div>
          </Field>
        )}
      </div>
    </Modal>
  );
}

/**
 * "Resend invite email" — only for somebody who has never signed in, and only when this deployment
 * can send email at all. Somebody who has already chosen a password does not need a fresh
 * invitation; "New password" in the same dialog is what their administrator wants instead.
 */
function ResendInviteButton({ user }: { user: UserDTO }) {
  const { run, pending } = useAction();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        run(() => resendInvite({ id: user.id }), {
          success: "Invite email sent again.",
          failure: "Couldn't send that invite. Try again.",
        })
      }
      className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--brand-primary)] hover:underline disabled:text-[var(--brand-gray)]"
    >
      {pending ? "Sending…" : "Resend invite email"}
    </button>
  );
}

function EditUserDialog({
  user,
  disciplines,
  inviteAvailable,
  onClose,
}: {
  user: UserDTO;
  disciplines: DisciplineDTO[];
  inviteAvailable: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { run, pending, error, fieldErrors, clearFieldError } = useAction();
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<RoleName>(user.role);
  const [companyName, setCompanyName] = useState(user.companyName ?? "");
  // The UTC reading, not the local one: the date is stored at UTC midnight and goes back out as
  // `new Date("YYYY-MM-DD")`, so reading it locally west of Greenwich would move the day back one
  // on every save until the contractor was locked out early.
  const [accessEnds, setAccessEnds] = useState(toUtcDateInputValue(user.accessExpiresAt));
  const [disciplineId, setDisciplineId] = useState(user.disciplineId ?? "");
  const [jobTitle, setJobTitle] = useState(user.jobTitle ?? "");
  const [password, setPassword] = useState("");

  // The account as it stands: a contractor saved before contractors needed a discipline may still be
  // saved without one, exactly as the server allows (src/lib/discipline-rules.ts).
  const before: DisciplineBefore = { role: user.role, disciplineId: user.disciplineId };
  const disciplineMissing = disciplineProblem(role, disciplineId, before) !== null;
  const needsCompany = role === "EXTERNAL";

  return (
    <Modal
      open
      title={`Edit ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={pending}
            disabled={
              !name.trim() || disciplineMissing || (needsCompany && !companyName.trim())
            }
            onClick={() =>
              run(
                () =>
                  updateUser({
                    id: user.id,
                    name: name.trim(),
                    role,
                    disciplineId: disciplineId || null,
                    jobTitle: jobTitle.trim() || null,
                    companyName: companyName.trim() || null,
                    accessExpiresAt: accessEndsValue(role, accessEnds),
                    ...(password ? { password } : {}),
                  }),
                {
                  success: "Changes saved.",
                  failure: "Couldn't save these changes. Try again.",
                  shownOnFields: [
                    "name",
                    "disciplineId",
                    "password",
                    ...(needsCompany ? ["companyName", "accessExpiresAt"] : []),
                  ],
                  onSuccess: () => {
                    router.refresh();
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
        {error ? <ErrorBanner message={error} /> : null}
        <Field label="Name" error={fieldError(fieldErrors, "name")}>
          <Input
            value={name}
            onChange={(event) => {
              clearFieldError("name");
              setName(event.target.value);
            }}
          />
        </Field>
        <Field label="Email" hint="Email addresses can't be changed here.">
          <Input value={user.email} disabled readOnly />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Role">
            <Select value={role} onChange={(event) => setRole(event.target.value as RoleName)}>
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Discipline"
            hint={disciplineHint(role, before)}
            error={fieldError(fieldErrors, "disciplineId")}
          >
            <Select
              value={disciplineId}
              onChange={(event) => {
                clearFieldError("disciplineId");
                setDisciplineId(event.target.value);
              }}
            >
              <option value="">No discipline</option>
              {disciplines.map((discipline) => (
                <option key={discipline.id} value={discipline.id}>
                  {discipline.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {needsCompany ? (
          <Field
            label="Company"
            hint="Shown beside their name everywhere, so everyone knows whose engineer they are."
            error={fieldError(fieldErrors, "companyName")}
          >
            <Input
              value={companyName}
              placeholder="e.g. Al Hassan Engineering"
              onChange={(event) => {
                clearFieldError("companyName");
                setCompanyName(event.target.value);
              }}
            />
          </Field>
        ) : null}
        {needsCompany ? (
          <Field
            label="Access ends"
            hint={ACCESS_ENDS_HINT}
            error={fieldError(fieldErrors, "accessExpiresAt")}
          >
            <DateInput
              value={accessEnds}
              onChange={(event) => {
                clearFieldError("accessExpiresAt");
                setAccessEnds(event.target.value);
              }}
            />
          </Field>
        ) : null}
        <Field label="Job title">
          <Input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} />
        </Field>
        <Field
          label="New password"
          hint="Leave empty to keep the current one."
          error={fieldError(fieldErrors, "password")}
        >
          <div className="flex items-center gap-2">
            <Input
              value={password}
              readOnly
              placeholder="Not changing"
              className="font-mono"
            />
            <Button
              variant="secondary"
              onClick={() => {
                clearFieldError("password");
                setPassword(generatePassword());
              }}
            >
              Generate
            </Button>
          </div>
        </Field>
        {password ? <PasswordPanel password={password} /> : null}
        {inviteAvailable && user.isActive && !user.lastLoginAt ? (
          <div className="space-y-1 border-t border-[var(--border)] pt-3">
            <ResendInviteButton user={user} />
            <p className="text-xs text-[var(--brand-gray)]">
              {user.name} hasn&apos;t signed in yet. Sending it again replaces the link already in
              their inbox.
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * The Edit button on the same row (or phone card) as `opener`. Deactivating someone, or turning off
 * their two-factor, swaps the button that opened the check for another once the list refreshes, so
 * focus goes to the row's Edit — which stays put — rather than to a button about to vanish.
 */
const editOnRowOf: FocusAfterClose = (opener) => {
  for (let element = opener?.parentElement; element; element = element.parentElement) {
    const edit = Array.from(element.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Edit",
    );
    if (edit) return edit;
  }
  return null;
};

function DeactivateDialog({ user, onClose }: { user: UserDTO; onClose: () => void }) {
  const router = useRouter();
  const { run, pending, error } = useAction();
  const afterDone = useRef<FocusAfterClose | null>(null);

  return (
    <Modal
      open
      size="sm"
      title="Deactivate user"
      focusAfterCloseRef={afterDone}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() =>
              run(() => deactivateUser({ id: user.id }), {
                success: `${user.name} can no longer sign in.`,
                failure: "Couldn't deactivate this user. Try again.",
                onSuccess: () => {
                  afterDone.current = editOnRowOf;
                  router.refresh();
                  onClose();
                },
              })
            }
          >
            Deactivate
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message={error} /> : null}
        <p>
          Deactivate {user.name}? They won&apos;t be able to sign in, but their history stays on
          record.
        </p>
      </div>
    </Modal>
  );
}

/**
 * Turning somebody else's two-factor off — the one door left when the phone is gone.
 *
 * An administrator's OWN row opens the same dialog and is told where to go instead, rather than
 * having the link hidden: this app explains a refusal, it does not remove the control. The server
 * refuses it too, and that refusal is the one that counts.
 */
function TurnOffTwoFactorDialog({
  user,
  isSelf,
  onClose,
}: {
  user: UserDTO;
  isSelf: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { run, pending, error } = useAction();
  const afterDone = useRef<FocusAfterClose | null>(null);

  if (isSelf) {
    return (
      <Modal
        open
        size="sm"
        title="Turn off two-factor"
        onClose={onClose}
        footer={
          <Button
            onClick={() => {
              onClose();
              router.push("/account");
            }}
          >
            Go to your account
          </Button>
        }
      >
        <p>
          You can&apos;t turn off two-factor for your own account from here — go to Your account to
          do that yourself.
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      open
      size="sm"
      title={`Turn off two-factor for ${user.name}?`}
      focusAfterCloseRef={afterDone}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() =>
              run(() => adminResetTwoFactor({ id: user.id }), {
                success: `Two-factor turned off for ${user.name}.`,
                failure: "Couldn't turn off two-factor for this person. Try again.",
                onSuccess: () => {
                  afterDone.current = editOnRowOf;
                  router.refresh();
                  onClose();
                },
              })
            }
          >
            {pending ? "Turning off…" : "Turn off two-factor"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error ? <ErrorBanner message={error} /> : null}
        <p>
          {user.name} will be signed in with just a password from now on. They can turn two-factor
          on again for themselves at any time.
        </p>
      </div>
    </Modal>
  );
}

function ReactivateButton({ user, full = false }: { user: UserDTO; full?: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction();

  function reactivate() {
    run(() => updateUser({ id: user.id, isActive: true }), {
      success: `${user.name} can sign in again.`,
      failure: "Couldn't reactivate this user. Try again.",
      onSuccess: () => router.refresh(),
    });
  }

  // On a phone card it is a full-width button; in the table it stays the small text link it was.
  if (full) {
    return (
      <Button variant="secondary" className="min-h-11 w-full" loading={pending} onClick={reactivate}>
        Reactivate
      </Button>
    );
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={reactivate}
      className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--brand-primary)] hover:underline disabled:text-[var(--brand-gray)]"
    >
      Reactivate
    </button>
  );
}

export function AdminUsersView({
  users,
  disciplines,
  inviteAvailable = false,
  currentUserId,
  editUserId,
}: {
  users: UserDTO[];
  disciplines: DisciplineDTO[];
  /** Whether this deployment can send email. False means the screen looks exactly as it always has. */
  inviteAvailable?: boolean;
  /** The signed-in administrator, so their own row explains the one thing they may not do here. */
  currentUserId?: string;
  /**
   * `/admin/users?edit=<id>` opens that person's Edit dialog straight away — the Team tab links here
   * to fix a contractor with no discipline. An id that is not in this company's list opens nothing.
   */
  editUserId?: string;
}) {
  const [search, setSearch] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [editing, setEditing] = useState<UserDTO | null>(
    () => users.find((user) => user.id === editUserId) ?? null,
  );
  const [deactivating, setDeactivating] = useState<UserDTO | null>(null);
  const [resettingTwoFactor, setResettingTwoFactor] = useState<UserDTO | null>(null);
  const [filters, setFilters] = useState<ActiveFilters>({ role: [], discipline: [], status: [] });

  const disciplineName = useMemo(
    () => new Map(disciplines.map((discipline) => [discipline.id, discipline])),
    [disciplines],
  );

  const dimensions: FilterDimension[] = [
    { key: "role", label: "Role", options: ROLE_OPTIONS },
    {
      key: "discipline",
      label: "Discipline",
      options: disciplines.map((discipline) => ({ value: discipline.id, label: discipline.name })),
    },
    {
      key: "status",
      label: "Status",
      options: [
        { value: "active", label: "Active" },
        { value: "deactivated", label: "Deactivated" },
      ],
    },
  ];

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return users.filter((user) => {
      const roles = filters.role ?? [];
      const disciplineIds = filters.discipline ?? [];
      const statuses = filters.status ?? [];
      if (needle && !`${user.name} ${user.email}`.toLowerCase().includes(needle)) return false;
      if (roles.length > 0 && !roles.includes(user.role)) return false;
      if (disciplineIds.length > 0 && !disciplineIds.includes(user.disciplineId ?? "")) return false;
      if (statuses.length > 0 && !statuses.includes(user.isActive ? "active" : "deactivated")) {
        return false;
      }
      return true;
    });
  }, [users, search, filters]);

  function clearFilters() {
    setSearch("");
    setFilters({ role: [], discipline: [], status: [] });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-[var(--brand-primary)]">Users</h1>
        <Button onClick={() => setNewOpen(true)}>+ New user</Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search users by name or email…"
          aria-label="Search users"
          className="max-w-xs"
        />
        <FilterChips filters={dimensions} active={filters} onChange={setFilters} />
      </div>

      {users.length === 0 ? (
        <EmptyState message="No people yet. Create the first account to get the team started." />
      ) : visible.length === 0 ? (
        <div className="py-8 text-center text-sm text-[var(--brand-text)]">
          <p>No users match your search.</p>
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex min-h-11 items-center mt-1 font-semibold text-[var(--brand-primary)] underline underline-offset-2"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <>
        <PhoneCardList label="People">
          {visible.map((user) => {
            const discipline = user.disciplineId ? disciplineName.get(user.disciplineId) : undefined;
            const isContractor = user.role === "EXTERNAL";
            const expired = isAccessExpired(user);
            return (
              <PhoneCard
                key={user.id}
                dimmed={!user.isActive}
                leading={<Avatar name={user.name} size={32} />}
                title={user.name}
                meta={<CompanyBadge companyName={user.companyName} />}
                fields={[
                  { label: "Email", value: user.email },
                  { label: "Role", value: ROLE_LABEL[user.role] },
                  {
                    label: "Discipline",
                    hidden: !discipline,
                    value: discipline ? (
                      <DisciplineDot colorHex={discipline.colorHex} code={discipline.name} showCode />
                    ) : null,
                  },
                  {
                    label: "Company",
                    hidden: !(isContractor && user.companyName),
                    value: user.companyName,
                  },
                  {
                    label: "Access",
                    hidden: !isContractor,
                    value: !user.accessExpiresAt ? (
                      <span className="text-[var(--brand-gray)]">No expiry</span>
                    ) : expired ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[var(--status-blocked)]">
                          {formatDateUtc(user.accessExpiresAt)}
                        </span>
                        <Badge color="var(--status-blocked)">Expired</Badge>
                      </span>
                    ) : (
                      formatDateUtc(user.accessExpiresAt)
                    ),
                  },
                  { label: "Last signed in", value: user.lastLoginAt ? formatDate(user.lastLoginAt) : "Never" },
                  {
                    label: "Status",
                    value: (
                      <span className="flex flex-wrap items-center gap-2">
                        {user.isActive ? (
                          <Badge color="var(--status-completed)">Active</Badge>
                        ) : (
                          <Badge color="var(--brand-gray)">Deactivated</Badge>
                        )}
                        {user.twoFactorEnabled ? (
                          <Badge color="var(--status-completed)">Two-factor on</Badge>
                        ) : null}
                      </span>
                    ),
                  },
                ]}
                actions={
                  <>
                    <Button variant="secondary" className="min-h-11 w-full" onClick={() => setEditing(user)}>
                      Edit
                    </Button>
                    {isContractor && user.accessExpiresAt && expired ? (
                      <Button variant="secondary" className="min-h-11 w-full" onClick={() => setEditing(user)}>
                        Extend access
                      </Button>
                    ) : null}
                    {user.isActive ? (
                      <Button variant="danger" className="min-h-11 w-full" onClick={() => setDeactivating(user)}>
                        Deactivate
                      </Button>
                    ) : (
                      <ReactivateButton user={user} full />
                    )}
                    {user.twoFactorEnabled ? (
                      <Button
                        variant="danger"
                        className="min-h-11 w-full"
                        onClick={() => setResettingTwoFactor(user)}
                      >
                        Turn off their two-factor
                      </Button>
                    ) : null}
                  </>
                }
              />
            );
          })}
        </PhoneCardList>
        <DesktopTable>
          <table className="w-full text-sm">
            <thead className="border-b border-[var(--border)] text-left text-xs uppercase tracking-wide text-[var(--brand-gray)]">
              <tr>
                <th className="px-3 py-2 font-semibold">Name</th>
                <th className="px-3 py-2 font-semibold">Email</th>
                <th className="px-3 py-2 font-semibold">Role</th>
                <th className="px-3 py-2 font-semibold">Discipline</th>
                <th className="px-3 py-2 font-semibold">Company</th>
                <th className="px-3 py-2 font-semibold">Access ends</th>
                <th className="px-3 py-2 font-semibold">Last signed in</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {visible.map((user) => {
                const discipline = user.disciplineId
                  ? disciplineName.get(user.disciplineId)
                  : undefined;
                const isContractor = user.role === "EXTERNAL";
                // Expired is worked out here, from the date — it is never stored.
                const expired = isAccessExpired(user);
                return (
                  <tr
                    key={user.id}
                    className={`h-11 hover:bg-[var(--page-bg)] ${user.isActive ? "" : "opacity-60"}`}
                  >
                    <td className="px-3">
                      <span className="flex flex-wrap items-center gap-2 font-semibold text-[var(--brand-ink)]">
                        {/* Initials and name stay on one line: a long name wraps beside its badge
                            instead of dropping under it. Only the company badge moves down. */}
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0">
                            <Avatar name={user.name} size={24} />
                          </span>
                          <CellText>{user.name}</CellText>
                        </span>
                        <CompanyBadge companyName={user.companyName} />
                      </span>
                    </td>
                    <td className="px-3 text-[var(--brand-text)]">
                      <CellText>{user.email}</CellText>
                    </td>
                    <td className="px-3 text-[var(--brand-text)]">{ROLE_LABEL[user.role]}</td>
                    <td className="px-3">
                      {discipline ? (
                        <DisciplineDot
                          colorHex={discipline.colorHex}
                          code={discipline.name}
                          showCode
                        />
                      ) : (
                        <span className="text-[var(--brand-gray)]">—</span>
                      )}
                    </td>
                    <td className="px-3 text-[var(--brand-text)]">
                      {isContractor && user.companyName ? (
                        user.companyName
                      ) : (
                        <span className="text-[var(--brand-gray)]">—</span>
                      )}
                    </td>
                    <td className="px-3">
                      {!isContractor ? (
                        <span className="text-[var(--brand-gray)]">—</span>
                      ) : !user.accessExpiresAt ? (
                        <span className="text-[var(--brand-gray)]">No expiry</span>
                      ) : expired ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-[var(--status-blocked)]">
                            {formatDateUtc(user.accessExpiresAt)}
                          </span>
                          <Badge color="var(--status-blocked)">Expired</Badge>
                          <button
                            type="button"
                            onClick={() => setEditing(user)}
                            className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                          >
                            Extend
                          </button>
                        </span>
                      ) : (
                        <span className="text-[var(--brand-text)]">
                          {formatDateUtc(user.accessExpiresAt)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 text-[var(--brand-text)]">
                      {user.lastLoginAt ? formatDate(user.lastLoginAt) : "Never"}
                    </td>
                    <td className="px-3">
                      <span className="flex flex-col items-start gap-1">
                        {user.isActive ? (
                          <Badge color="var(--status-completed)">Active</Badge>
                        ) : (
                          <Badge color="var(--brand-gray)">Deactivated</Badge>
                        )}
                        {/* Nothing renders when it is off — the table stays as clean as it is. */}
                        {user.twoFactorEnabled ? (
                          <Badge color="var(--status-completed)">Two-factor on</Badge>
                        ) : null}
                      </span>
                    </td>
                    <td className="px-3">
                      <span className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setEditing(user)}
                          className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                        >
                          Edit
                        </button>
                        {user.isActive ? (
                          <button
                            type="button"
                            onClick={() => setDeactivating(user)}
                            className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--status-blocked)] hover:underline"
                          >
                            Deactivate
                          </button>
                        ) : (
                          <ReactivateButton user={user} />
                        )}
                        {user.twoFactorEnabled ? (
                          <button
                            type="button"
                            onClick={() => setResettingTwoFactor(user)}
                            className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--status-blocked)] hover:underline"
                          >
                            Turn off their two-factor
                          </button>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DesktopTable>
        </>
      )}

      {hasActiveFilters(filters) && visible.length > 0 ? (
        <button
          type="button"
          onClick={clearFilters}
          className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--brand-primary)] underline underline-offset-2"
        >
          Clear filters
        </button>
      ) : null}

      <NewUserDialog
        disciplines={disciplines}
        inviteAvailable={inviteAvailable}
        open={newOpen}
        onOpen={() => setNewOpen(true)}
        onClose={() => setNewOpen(false)}
      />
      {editing ? (
        <EditUserDialog
          user={editing}
          disciplines={disciplines}
          inviteAvailable={inviteAvailable}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {deactivating ? (
        <DeactivateDialog user={deactivating} onClose={() => setDeactivating(null)} />
      ) : null}
      {resettingTwoFactor ? (
        <TurnOffTwoFactorDialog
          user={resettingTwoFactor}
          isSelf={resettingTwoFactor.id === currentUserId}
          onClose={() => setResettingTwoFactor(null)}
        />
      ) : null}
    </div>
  );
}
