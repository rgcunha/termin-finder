import { describe, expect, it } from "bun:test";
import {
  type Answers,
  parseAnswers,
  toAgeQuestion,
  toCurrentHalfYear,
  toCurrentYear,
  toNextQuestion,
  toProfile,
} from "../checkup-questions";

const now = new Date("2026-12-18T10:00:00.000Z");
// 31 December in UTC, but already New Year in Berlin.
const newYearInBerlin = new Date("2026-12-31T23:30:00.000Z");

// Answers that a test knows to be valid.
function toAnswers(answersText: string, at = now): Answers {
  const answers = parseAnswers(answersText, at);
  if (!answers) throw new Error(`Invalid answers in the test: ${answersText}`);
  return answers;
}

function toActions(buttons = [] as { action: string }[]): string[] {
  return buttons.map(({ action }) => action);
}

describe("questions", () => {
  it("asks for the age group first", () => {
    const { text, buttons } = toAgeQuestion();

    expect(text).toBe("How old are you?");
    expect(buttons?.map(({ text }) => text)).toEqual(["18–34", "35–59", "60–74", "75 or older"]);
    expect(toActions(buttons)).toEqual(["ans:18-34", "ans:35-59", "ans:60-74", "ans:75+"]);
  });

  it("asks for the year of the last skin cancer screening, with earlier and never", () => {
    const question = toNextQuestion(toAnswers("35-59"), now);

    expect(question?.text).toBe("When did you last have a skin cancer screening?");
    expect(question?.buttons).toEqual([
      { text: "2026", action: "ans:35-59.2026" },
      { text: "2025", action: "ans:35-59.2025" },
      { text: "2024", action: "ans:35-59.2024" },
      { text: "Earlier", action: "ans:35-59.2023" },
      { text: "Never or don't remember", action: "ans:35-59.-" },
    ]);
  });

  it("then asks for the general check-up", () => {
    const question = toNextQuestion(toAnswers("18-34.-"), now);

    expect(question?.text).toBe("When did you last have a general check-up?");
    expect(toActions(question?.buttons).at(-1)).toBe("ans:18-34.-.-");
  });

  it("asks about the dentist for the current half-year only", () => {
    const question = toNextQuestion(toAnswers("35-59.2025.-"), now);

    expect(question?.text).toBe("Have you had a dentist check-up since 1 July 2026?");
    expect(question?.buttons).toEqual([
      { text: "Yes", action: "ans:35-59.2025.-.2026-H2" },
      { text: "No or don't remember", action: "ans:35-59.2025.-.-" },
    ]);
  });

  it("asks nothing more after the last answer", () => {
    expect(toNextQuestion(toAnswers("35-59.2025.-.2026-H2"), now)).toBeNull();
  });

  it("uses the year in Berlin", () => {
    const question = toNextQuestion(toAnswers("35-59", newYearInBerlin), newYearInBerlin);

    expect(toActions(question?.buttons)[0]).toBe("ans:35-59.2027");
    expect(toCurrentYear(newYearInBerlin)).toBe(2027);
    expect(toCurrentHalfYear(newYearInBerlin)).toBe("2027-H1");
    expect(toCurrentHalfYear(new Date("2026-06-30T22:30:00.000Z"))).toBe("2026-H2");
  });
});

describe("parseAnswers", () => {
  it("reads the answers so far", () => {
    expect(parseAnswers("35-59.2023.-.2026-H2", now)).toEqual({
      ageGroup: "35-59",
      periods: ["2023", null, "2026-H2"],
    });
  });

  it("accepts a question shown on 31 December and answered on 1 January", () => {
    const newYear = new Date("2027-01-01T08:00:00.000Z");

    expect(parseAnswers("35-59.2023.2023.2026-H2", newYear)).not.toBeNull();
    expect(parseAnswers("35-59.2023.2023.2027-H1", newYear)).not.toBeNull();
  });

  it.each([
    "",
    "40-49",
    "toString",
    "35-59.",
    "35-59.2027",
    "35-59.2021",
    "35-59.25",
    "35-59.2026-H2",
    "35-59.2025.2025.2025",
    "35-59.2025.2025.2027-H1",
    "35-59.2025.2025.2026-H3",
    "35-59.2025.2025.2025-H2",
    "35-59.2025.2025.1900-H1",
    "35-59.-.-.-.-",
  ])("rejects %p, which the bot can't have sent", (answersText) => {
    expect(parseAnswers(answersText, now)).toBeNull();
  });
});

describe("toProfile", () => {
  it("leaves out the check-ups without a date", () => {
    const answers = toAnswers("60-74.2024.-.2026-H2");

    expect(toProfile(answers)).toEqual({
      ageGroup: "60-74",
      lastCheckups: { skin: "2024", dentist: "2026-H2" },
    });
  });
});
