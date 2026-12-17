import { describe, expect, it, mock } from "bun:test";
import { createFakeHealthProfile } from "../../clients/__tests__/fake-health-profile";
import type { Coverage, Profile } from "../../clients/health-profile";
import createCheckups from "../checkups";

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

type SetupOptions = { now?: string };

function setup({ now = "2026-12-18T10:00:00.000Z" }: SetupOptions = {}) {
  const healthProfile = createFakeHealthProfile(coverages);
  const logger = { error: mock((_message: string, _payload?: Record<string, unknown>) => {}) };
  const checkups = createCheckups({
    healthProfileClient: healthProfile.client,
    logger,
    now: () => new Date(now),
  });
  return { checkups, healthProfile, logger };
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

  it("asks for consent when nothing is stored, and stores nothing", async () => {
    const { checkups, healthProfile } = setup();

    const { text } = await checkups.showCheckups(chatId);

    expect(text).toContain("I store your age group and the year you last had each check-up");
    expect(text).toContain("until you send /stop");
    expect(text).toContain("please don't enter real health data");
    expect(healthProfile.profiles.size).toBe(0);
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
