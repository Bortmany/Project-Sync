// The server's own wording for a project name or code of the wrong length, and the plain default
// every other short text box now gives (13 Dec 2026: a long name came back as only "Invalid input").

import { describe, expect, it } from "vitest";
import {
  CreateMainTaskInput,
  CreatePersonalTaskInput,
  CreateProjectInput,
  PROJECT_CODE_MAX,
  PROJECT_CODE_MIN,
  PROJECT_NAME_MAX,
  SHORT_TEXT_TOO_LONG,
  UpdateProjectInput,
  disciplineTaskTitleFor,
  disciplineTaskTitleTooLong,
  mainTaskTitleTooLongFor,
  projectCodeOutOfRange,
  projectNameTooLong,
  toFieldErrors,
} from "@/lib/zod-schemas";

const base = { name: "Pipeline", code: "PL-1", description: "", disciplineIds: [], members: [] };

function refusal(result: { success: boolean; error?: unknown }): Record<string, string[]> {
  expect(result.success).toBe(false);
  return toFieldErrors((result as { error: Parameters<typeof toFieldErrors>[0] }).error);
}

describe("project name and code limits", () => {
  it("are the numbers the screens read", () => {
    expect(PROJECT_NAME_MAX).toBe(200);
    expect(PROJECT_CODE_MIN).toBe(2);
    expect(PROJECT_CODE_MAX).toBe(20);
  });

  it("a 201-character name is refused with a sentence that names the limit and the length", () => {
    const sentence = "Project names can be up to 200 characters. This one is 201.";
    expect(refusal(CreateProjectInput.safeParse({ ...base, name: "x".repeat(201) })).name).toEqual([sentence]);
    expect(refusal(UpdateProjectInput.safeParse({ id: "pr-1", name: "x".repeat(201) })).name).toEqual([sentence]);
    expect(projectNameTooLong("x".repeat(201))).toBe(sentence);
  });

  it("200 characters is fine, and spaces round the name are not counted", () => {
    expect(CreateProjectInput.safeParse({ ...base, name: "x".repeat(200) }).success).toBe(true);
    expect(CreateProjectInput.safeParse({ ...base, name: `  ${"x".repeat(200)}  ` }).success).toBe(true);
    expect(projectNameTooLong("x".repeat(200))).toBeNull();
  });

  it("a 1-character code and a 21-character code are refused with the 2-to-20 sentence", () => {
    expect(refusal(CreateProjectInput.safeParse({ ...base, code: "A" })).code).toEqual([
      "Project codes are 2 to 20 characters. This one is 1.",
    ]);
    expect(refusal(CreateProjectInput.safeParse({ ...base, code: "A".repeat(21) })).code).toEqual([
      "Project codes are 2 to 20 characters. This one is 21.",
    ]);
    expect(projectCodeOutOfRange("A")).toBe("Project codes are 2 to 20 characters. This one is 1.");
    expect(projectCodeOutOfRange("A".repeat(21))).toBe("Project codes are 2 to 20 characters. This one is 21.");
  });

  it("2 and 20 characters are fine, and the code is still upper-cased", () => {
    const two = CreateProjectInput.safeParse({ ...base, code: "ab" });
    expect(two.success && two.data.code).toBe("AB");
    expect(CreateProjectInput.safeParse({ ...base, code: "A".repeat(20) }).success).toBe(true);
  });

  it("never answers with the library's stock wording", () => {
    const errors = refusal(
      CreateProjectInput.safeParse({ ...base, name: "x".repeat(201), code: "A".repeat(21) }),
    );
    for (const message of Object.values(errors).flat()) {
      expect(message).not.toMatch(/Invalid input|Too big|Too small|expected string/);
    }
  });
});

describe("every other short text box", () => {
  it("says 'Keep this to 200 characters or fewer.' at 201 characters", () => {
    expect(SHORT_TEXT_TOO_LONG).toBe("Keep this to 200 characters or fewer.");
    expect(refusal(CreatePersonalTaskInput.safeParse({ title: "t".repeat(201) })).title).toEqual([
      SHORT_TEXT_TOO_LONG,
    ]);
    const mainTask = refusal(
      CreateMainTaskInput.safeParse({
        projectId: "pr-1",
        title: "t".repeat(201),
        description: "",
        priority: "LOW",
        deadline: new Date("2027-01-01"),
        disciplineTasks: [],
      }),
    );
    expect(mainTask.title).toEqual([SHORT_TEXT_TOO_LONG]);
  });
});

describe("a main task title with each discipline's name put in front", () => {
  it("is fine while every combined title is 200 characters or fewer", () => {
    // "Mechanical — " is 13 characters, so 187 is the most the title can be.
    expect(mainTaskTitleTooLongFor("t".repeat(187), ["Mechanical"])).toBeNull();
    expect(disciplineTaskTitleFor("Mechanical", "t".repeat(187))).toHaveLength(200);
    expect(mainTaskTitleTooLongFor("", ["Mechanical"])).toBeNull();
    expect(mainTaskTitleTooLongFor("t".repeat(200), [])).toBeNull();
  });

  it("names the longest ticked discipline, the room left and the current length", () => {
    const problem = mainTaskTitleTooLongFor("t".repeat(190), ["HSE", "Mechanical", "Civil"]);
    expect(problem?.message).toBe(
      'With "Mechanical" added in front, this title can be up to 187 characters. This one is 190.',
    );
    expect(problem?.announcement).toBe('With "Mechanical" added in front, this title is too long. Shorten it.');
    expect(problem?.announcement).not.toMatch(/\d/);
  });

  it("agrees with the server: what it lets through, the server accepts", () => {
    for (const length of [186, 187, 188]) {
      const title = "t".repeat(length);
      const combined = disciplineTaskTitleFor("Mechanical", title);
      const server = CreateMainTaskInput.safeParse({
        projectId: "pr-1",
        title,
        description: "",
        priority: "LOW",
        deadline: new Date("2027-01-01"),
        disciplineTasks: [{ disciplineId: "d-1", title: combined, deadline: new Date("2027-01-01") }],
      });
      expect(server.success).toBe(mainTaskTitleTooLongFor(title, ["Mechanical"]) === null);
    }
  });
});

describe("a discipline task title on its own (Add a discipline task)", () => {
  it("fits at 200 characters and names the limit and length at 201", () => {
    expect(disciplineTaskTitleTooLong("t".repeat(200))).toBeNull();
    expect(disciplineTaskTitleTooLong(`  ${"t".repeat(200)}  `)).toBeNull();
    expect(disciplineTaskTitleTooLong("t".repeat(201))).toBe(
      "Discipline task titles can be up to 200 characters. This one is 201.",
    );
  });
});
