// @vitest-environment jsdom
//
// Admin → Users → "+ New user": the "User created" panel shows the password that was saved with
// that person — never the one a later form made (November 2026 test sweep).
//
// The fault: create a user, close the form with Escape while the save is still going, and open
// "+ New user" again. Closing made a fresh password for the next form; when the first save finished,
// the panel showed that NEW password for the person just saved — one that would never sign them in.
// The fix fixes the password at the press of Create user and shows exactly that.
//
// And the same save with the form left CLOSED (Escape mid-save, no reopen): the person was saved but
// the panel never appeared, so their password was lost. The result now opens the panel by itself.

import { useState } from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ replace: () => undefined, refresh: () => undefined, push: () => undefined }),
}));

// The server actions are never reached from a browser test; createUser's answer is held back until
// the test lets it go, so the dialog can be closed and reopened while the save is "still going".
const actions = vi.hoisted(() => ({
  createUser: vi.fn(),
  updateUser: vi.fn(),
  deactivateUser: vi.fn(),
  resendInvite: vi.fn(),
  adminResetTwoFactor: vi.fn(),
}));
vi.mock("@/components/actions", () => actions);

import { AdminUsersView } from "@/components/admin/admin-users-view";
import { ToastProvider } from "@/components/ui";
import type { ActionResult, DisciplineDTO, UserDTO } from "@/lib/zod-schemas";

function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

const disciplines = [
  { id: "d-mech", code: "MECH", name: "Mechanical", colorHex: "#1F6FEB", sortOrder: 1 },
] as unknown as DisciplineDTO[];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/** The read-only "First password" box — the only read-only box in the New user form. */
function firstPasswordBox(dialog: HTMLElement): HTMLInputElement {
  const box = dialog.querySelector<HTMLInputElement>("input[readonly]");
  if (!box) throw new Error("No First password box in the New user form.");
  return box;
}

describe("New user — the created panel's password", () => {
  it("shows the password sent with the saved user after the form was closed and reopened mid-save", async () => {
    const user = userEvent.setup();
    let finish: (result: ActionResult<UserDTO>) => void = () => undefined;
    const sentPasswords: string[] = [];
    actions.createUser.mockImplementation((input: { password?: string }) => {
      sentPasswords.push(input.password ?? "");
      return new Promise<ActionResult<UserDTO>>((resolve) => {
        finish = resolve;
      });
    });

    render(
      <Providers>
        <AdminUsersView users={[]} disciplines={disciplines} />
      </Providers>,
    );

    await user.click(screen.getByRole("button", { name: "+ New user" }));
    let dialog = screen.getByRole("dialog", { name: "New user" });
    await user.type(within(dialog).getByLabelText("Name"), "Salma Al Harthy");
    await user.type(within(dialog).getByLabelText("Email"), "salma@example.com");
    await user.selectOptions(within(dialog).getByLabelText("Discipline"), "d-mech");
    const savedPassword = firstPasswordBox(dialog).value;

    await user.click(within(dialog).getByRole("button", { name: /Create user/ }));
    expect(actions.createUser).toHaveBeenCalledTimes(1);
    expect(sentPasswords[0]).toBe(savedPassword);

    // Close while the save is still going, then start the next one.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "New user" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "+ New user" }));
    dialog = screen.getByRole("dialog", { name: "New user" });
    const nextFormPassword = firstPasswordBox(dialog).value;
    expect(nextFormPassword).not.toBe(savedPassword);

    // The first save comes back now.
    await act(async () => {
      finish({
        ok: true,
        data: { id: "u-new", name: "Salma Al Harthy", email: "salma@example.com" } as UserDTO,
      });
    });

    const panel = await screen.findByRole("dialog", { name: "User created" });
    expect(within(panel).getByText(savedPassword)).toBeTruthy();
    expect(within(panel).queryByText(nextFormPassword)).toBeNull();
  });

  it("still shows the saved password when the form was closed mid-save and never reopened", async () => {
    const user = userEvent.setup();
    let finish: (result: ActionResult<UserDTO>) => void = () => undefined;
    actions.createUser.mockImplementation(
      () =>
        new Promise<ActionResult<UserDTO>>((resolve) => {
          finish = resolve;
        }),
    );

    render(
      <Providers>
        <AdminUsersView users={[]} disciplines={disciplines} />
      </Providers>,
    );

    await user.click(screen.getByRole("button", { name: "+ New user" }));
    const dialog = screen.getByRole("dialog", { name: "New user" });
    await user.type(within(dialog).getByLabelText("Name"), "Aisha Al Rawahi");
    await user.type(within(dialog).getByLabelText("Email"), "aisha@example.com");
    await user.selectOptions(within(dialog).getByLabelText("Discipline"), "d-mech");
    const savedPassword = firstPasswordBox(dialog).value;
    await user.click(within(dialog).getByRole("button", { name: /Create user/ }));

    // Escape while the save is going, and leave the form closed.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      finish({
        ok: true,
        data: { id: "u-new", name: "Aisha Al Rawahi", email: "aisha@example.com" } as UserDTO,
      });
    });

    // The result opens by itself: the only place this password is ever shown.
    const panel = await screen.findByRole("dialog", { name: "User created" });
    expect(within(panel).getByText("aisha@example.com")).toBeTruthy();
    expect(within(panel).getByText(savedPassword)).toBeTruthy();

    // Done closes it, and the next form starts empty with a different password.
    await user.click(within(panel).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "+ New user" }));
    const next = screen.getByRole("dialog", { name: "New user" });
    expect((within(next).getByLabelText("Name") as HTMLInputElement).value).toBe("");
    expect(firstPasswordBox(next).value).not.toBe(savedPassword);
  });

  it("shows the password from the box on an ordinary save", async () => {
    const user = userEvent.setup();
    actions.createUser.mockResolvedValue({
      ok: true,
      data: { id: "u-new", name: "Hamed Al Busaidi", email: "hamed@example.com" } as UserDTO,
    });

    render(
      <Providers>
        <AdminUsersView users={[]} disciplines={disciplines} />
      </Providers>,
    );

    await user.click(screen.getByRole("button", { name: "+ New user" }));
    const dialog = screen.getByRole("dialog", { name: "New user" });
    await user.type(within(dialog).getByLabelText("Name"), "Hamed Al Busaidi");
    await user.type(within(dialog).getByLabelText("Email"), "hamed@example.com");
    await user.selectOptions(within(dialog).getByLabelText("Discipline"), "d-mech");
    const password = firstPasswordBox(dialog).value;
    await user.click(within(dialog).getByRole("button", { name: /Create user/ }));

    const panel = await screen.findByRole("dialog", { name: "User created" });
    expect(within(panel).getByText(password)).toBeTruthy();
    expect(actions.createUser.mock.calls[0][0].password).toBe(password);
  });
});
