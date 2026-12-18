import { describe, expect, it, mock } from "bun:test";
import { createFakeHealthProfile } from "../../clients/__tests__/fake-health-profile";
import type { Coverage, Profile } from "../../clients/health-profile";
import type { Answers } from "../checkup-questions";
import createCheckups, { type Checkups } from "../checkups";

const chatId = "424242";
const profile: Profile = { ageGroup: "35-59", lastCheckups: { skin: "2025" } };
const coverages: Coverage[] = [
  {
    checkupId: "skin",
    coveredNow: false,
    coveredFrom: "2027",
    coveredFromAge: null,
    sourceUrl: "https://example.test/kfe",
    sourceCheckedOn: "2026-12-17",
  },
  {
    checkupId: "checkup",
    coveredNow: true,
    coveredFrom: null,
    coveredFromAge: null,
    sourceUrl: "https://example.test/gu",
    sourceCheckedOn: "2026-12-17",
  },
  {
    checkupId: "dentist",
    coveredNow: true,
    coveredFrom: null,
    coveredFromAge: null,
    sourceUrl: "https://example.test/bmg",
    sourceCheckedOn: "2026-12-17",
  },
];

type SetupOptions = { now?: string; storedCoverages?: Coverage[] };

function setup({
  now = "2026-12-18T10:00:00.000Z",
  storedCoverages = coverages,
}: SetupOptions = {}) {
  const healthProfile = createFakeHealthProfile(storedCoverages);
  const logger = { error: mock((_message: string, _payload?: Record<string, unknown>) => {}) };
  const checkups = createCheckups({
    healthProfileClient: healthProfile.client,
    logger,
    now: () => new Date(now),
  });
  return { checkups, healthProfile, logger };
}

// Answers that a test knows to be valid.
function toAnswers(checkups: Checkups, answersText: string): Answers {
  const answers = checkups.parseAnswers(answersText);
  if (!answers) throw new Error(`Invalid answers in the test: ${answersText}`);
  return answers;
}

describe("/checkups", () => {
  it("shows the overview for the stored answers", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);

    const { text } = await checkups.showCheckups(chatId);

    expect(text).toContain("age 35–59");
    expect(text).toContain("• Skin cancer screening: covered again from 2027");
    expect(text).toContain("• General check-up: covered now");
  });

  it("leaves out check-ups the bot doesn't know, such as one the service added later", async () => {
    const unknownCoverage = { ...coverages[1], checkupId: "flu" } as unknown as Coverage;
    const { checkups, healthProfile } = setup({ storedCoverages: [...coverages, unknownCoverage] });
    healthProfile.profiles.set(chatId, profile);

    const { text, buttons } = await checkups.showCheckups(chatId);

    expect(text).toContain("• General check-up: covered now");
    expect(text).not.toContain("flu");
    expect(JSON.stringify(buttons)).not.toContain("flu");
  });

  it("asks for consent when nothing is stored, and stores nothing", async () => {
    const { checkups, healthProfile } = setup();

    const { text } = await checkups.showCheckups(chatId);

    expect(text).toContain("I store your age group and the year you last had each check-up");
    expect(text).toContain("until you send /stop");
    expect(text).toContain("please don't enter real health data");
    expect(healthProfile.profiles.size).toBe(0);
  });

  it("asks for consent with two buttons", async () => {
    const { checkups } = setup();

    const { buttons } = await checkups.showCheckups(chatId);

    expect(buttons).toEqual([
      { text: "I agree", action: "checkups:agree" },
      { text: "No thanks", action: "checkups:decline" },
    ]);
  });

  it("says when the service can't be reached, and logs neither the user nor the answers", async () => {
    const { checkups, healthProfile, logger } = setup();
    healthProfile.profiles.set(chatId, profile);
    healthProfile.state.isDown = true;

    const { text } = await checkups.showCheckups(chatId);

    expect(text).toBe("I can't reach your check-up answers right now. Please try again later.");
    expect(logger.error).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(logger.error.mock.calls);
    expect(logged).toContain("Health profile service");
    expect(logged).not.toContain(chatId);
    expect(logged).not.toContain("35-59");
  });
});

describe("consent and questions", () => {
  it("stores nothing when the user declines", async () => {
    const { checkups, healthProfile } = setup();

    const { text } = await checkups.decline();

    expect(text).toBe("OK, I haven't stored anything. /termin works without answers.");
    expect(healthProfile.profiles.size).toBe(0);
  });

  it("asks for the age group when the user agrees", async () => {
    const { checkups } = setup();

    const { text } = await checkups.askQuestions();

    expect(text).toBe("How old are you?");
  });

  it("asks the next question and stores nothing before the last answer", async () => {
    const { checkups, healthProfile } = setup();

    const { text } = await checkups.answer(chatId, toAnswers(checkups, "35-59.2025.-"));

    expect(text).toContain("dentist");
    expect(healthProfile.profiles.size).toBe(0);
  });

  it("stores the answers after the last one and shows the overview", async () => {
    const { checkups, healthProfile } = setup();

    const { text } = await checkups.answer(chatId, toAnswers(checkups, "35-59.2025.-.2026-H2"));

    expect(healthProfile.profiles.get(chatId)).toEqual({
      ageGroup: "35-59",
      lastCheckups: { skin: "2025", dentist: "2026-H2" },
    });
    expect(text).toContain("🩺 What public insurance covers for you, age 35–59:");
  });

  it("says when the answers can't be stored", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.state.isDown = true;

    const { text } = await checkups.answer(chatId, toAnswers(checkups, "35-59.2025.-.2026-H2"));

    expect(text).toContain("I can't reach your check-up answers");
  });

  it("recognises only answers the bot could have sent", () => {
    const { checkups } = setup();

    expect(checkups.parseAnswers("35-59.2025")).toEqual({ ageGroup: "35-59", periods: ["2025"] });
    expect(checkups.parseAnswers("35-59.2030")).toBeNull();
  });
});

describe("overview buttons", () => {
  it('offers a search and "I\'ve been" for each check-up covered now, and a change', async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);

    const { buttons } = await checkups.showCheckups(chatId);

    expect(buttons).toEqual([
      { text: "🔎 Find a general check-up", action: "termin:checkup" },
      { text: "✅ I've had my general check-up", action: "been:checkup" },
      { text: "🔎 Find a dentist check-up", action: "termin:dentist" },
      { text: "✅ I've had my dentist check-up", action: "been:dentist" },
      { text: "🔔 Remind me when the skin cancer screening is covered", action: "remind:skin" },
      { text: "Change answers", action: "checkups:change" },
    ]);
  });

  it("records a check-up in the current year in Berlin and keeps the other answers", async () => {
    const { checkups, healthProfile } = setup({ now: "2026-12-31T23:30:00.000Z" });
    healthProfile.profiles.set(chatId, profile);

    const { text } = await checkups.markDone(chatId, "checkup");

    expect(healthProfile.profiles.get(chatId)).toEqual({
      ageGroup: "35-59",
      lastCheckups: { skin: "2025", checkup: "2027" },
    });
    expect(text).toContain("🩺 What public insurance covers for you");
  });

  it("records the dentist in the current half-year", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);

    await checkups.markDone(chatId, "dentist");

    expect(healthProfile.profiles.get(chatId)?.lastCheckups.dentist).toBe("2026-H2");
  });

  it("asks the questions again without consent, and keeps the old answers until the last", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);

    const { text } = await checkups.changeAnswers(chatId);
    await checkups.answer(chatId, toAnswers(checkups, "18-34.-.-"));

    expect(text).toBe("How old are you?");
    expect(healthProfile.profiles.get(chatId)).toEqual(profile);
  });

  it.each([
    [
      "I've been",
      (checkups: ReturnType<typeof setup>["checkups"]) => checkups.markDone(chatId, "skin"),
    ],
    [
      "Change answers",
      (checkups: ReturnType<typeof setup>["checkups"]) => checkups.changeAnswers(chatId),
    ],
  ])(
    "asks for consent after /stop when %s is pressed, and stores nothing",
    async (_name, press) => {
      const { checkups, healthProfile } = setup();

      const { text } = await press(checkups);

      expect(text).toContain("I store your age group");
      expect(healthProfile.profiles.size).toBe(0);
    }
  );
});

describe("reminders", () => {
  function toActions(reply: { buttons?: { action: string }[] }): string[] {
    return (reply.buttons ?? []).map(({ action }) => action);
  }

  it("stores a reminder and shows it in the overview", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);

    const overview = await checkups.remind(chatId, "skin");

    expect(healthProfile.reminders.get(chatId)).toEqual(new Set(["skin"]));
    expect(overview.text).toContain("• Skin cancer screening: covered again from 2027 🔔");
    expect(toActions(overview)).toContain("unremind:skin");
    expect(toActions(overview)).not.toContain("remind:skin");
  });

  it("deletes a reminder", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);
    await checkups.remind(chatId, "skin");

    const overview = await checkups.unremind(chatId, "skin");

    expect(healthProfile.reminders.get(chatId)?.size).toBe(0);
    expect(toActions(overview)).toContain("remind:skin");
  });

  it("stores nothing for a check-up that is covered by now, as from an old overview", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);

    const overview = await checkups.remind(chatId, "dentist");

    expect(healthProfile.reminders.has(chatId)).toBe(false);
    expect(overview.text).toContain("🩺 What public insurance covers for you");
  });

  it("offers no reminder for a check-up covered from an age", async () => {
    const fromAge = { ...coverages[0], coveredFrom: null, coveredFromAge: 35 };
    const { checkups, healthProfile } = setup({ storedCoverages: [fromAge] });
    healthProfile.profiles.set(chatId, profile);

    expect(toActions(await checkups.showCheckups(chatId))).toEqual(["checkups:change"]);
    await checkups.remind(chatId, "skin");
    expect(healthProfile.reminders.has(chatId)).toBe(false);
  });

  it("keeps a reminder cancellable when its check-up is covered now", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);
    healthProfile.reminders.set(chatId, new Set(["dentist"]));

    expect(toActions(await checkups.showCheckups(chatId))).toContain("unremind:dentist");
  });

  it("keeps the reminders in the overview after new answers", async () => {
    const { checkups, healthProfile } = setup();
    healthProfile.profiles.set(chatId, profile);
    await checkups.remind(chatId, "skin");

    const overview = await checkups.answer(chatId, toAnswers(checkups, "35-59.2025.-.2026-H2"));

    expect(toActions(overview)).toContain("unremind:skin");
  });

  it.each([
    ["🔔", (checkups: Checkups) => checkups.remind(chatId, "skin")],
    ["🔕", (checkups: Checkups) => checkups.unremind(chatId, "skin")],
  ])(
    "asks for consent after /stop when %s is pressed, and stores nothing",
    async (_name, press) => {
      const { checkups, healthProfile } = setup();
      healthProfile.reminders.set("another-user", new Set(["skin"]));

      const { text } = await press(checkups);

      expect(text).toContain("I store your age group");
      expect(healthProfile.reminders.has(chatId)).toBe(false);
      expect(healthProfile.reminders.get("another-user")).toEqual(new Set(["skin"]));
    }
  );
});
