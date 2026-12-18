import { describe, expect, it, mock } from "bun:test";
import { TelegramError } from "telegraf";
import { createFakeHealthProfile } from "../../../clients/__tests__/fake-health-profile";
import type { Coverage } from "../../../clients/health-profile";
import type { CheckupId } from "../../../config/preventive-services";
import createRemindersProcessor from "../reminders";

const userIds = ["424242", "434343"];

const coveredNow: Coverage = {
  checkupId: "dentist",
  coveredNow: true,
  coveredFrom: null,
  coveredFromAge: null,
  sourceUrl: "https://example.test/bmg",
  sourceCheckedOn: "2026-12-17",
};
const notYet: Coverage = {
  ...coveredNow,
  checkupId: "skin",
  coveredNow: false,
  coveredFrom: "2028",
};

type SetupOptions = {
  send?: (chatId: string, checkupId: CheckupId) => Promise<void>;
};

// Each user has a reminder for the dentist, which is due, and for skin, which isn't.
function setup({ send = async () => {} }: SetupOptions = {}) {
  const healthProfile = createFakeHealthProfile([coveredNow, notYet]);
  for (const userId of userIds) {
    healthProfile.profiles.set(userId, { ageGroup: "35-59", lastCheckups: {} });
    healthProfile.reminders.set(userId, new Set<CheckupId>(["dentist", "skin"]));
  }
  const sendReminder = mock(send);
  const logger = {
    info: mock((_message: string, _payload?: Record<string, unknown>) => {}),
    error: mock((_message: string, _payload?: Record<string, unknown>) => {}),
  };
  const processor = createRemindersProcessor({
    healthProfileClient: healthProfile.client,
    sendReminder,
    logger,
  });
  return { processor, healthProfile, sendReminder, logger };
}

function toLogged(logger: ReturnType<typeof setup>["logger"]): string {
  return JSON.stringify([...logger.info.mock.calls, ...logger.error.mock.calls]);
}

describe("reminder job", () => {
  it("sends each due reminder once, then deletes it", async () => {
    const { processor, healthProfile, sendReminder } = setup();

    await processor.execute();
    await processor.execute();

    expect(sendReminder.mock.calls).toEqual([
      ["424242", "dentist"],
      ["434343", "dentist"],
    ]);
    expect(healthProfile.reminders.get("424242")).toEqual(new Set(["skin"]));
  });

  it.each([
    [403, "Forbidden: bot was blocked by the user"],
    [400, "Bad Request: chat not found"],
  ])("deletes a reminder that Telegram refuses with %i", async (code, description) => {
    const { processor, healthProfile } = setup({
      send: async () => {
        throw new TelegramError({ error_code: code, description });
      },
    });

    await processor.execute();

    expect(healthProfile.reminders.get("424242")).toEqual(new Set(["skin"]));
  });

  it("keeps a reminder that couldn't be sent for another reason, and goes on", async () => {
    const { processor, healthProfile, sendReminder, logger } = setup({
      send: async (chatId) => {
        if (chatId === "424242")
          throw new Error(`request to https://api.telegram.org/bot-token failed`);
      },
    });

    await processor.execute();

    expect(sendReminder).toHaveBeenCalledTimes(2);
    expect(healthProfile.reminders.get("424242")).toEqual(new Set(["dentist", "skin"]));
    expect(healthProfile.reminders.get("434343")).toEqual(new Set(["skin"]));
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(toLogged(logger)).not.toContain("bot-token");
  });

  it("deletes a reminder for a check-up this version of the bot doesn't know", async () => {
    const { processor, healthProfile, sendReminder } = setup();
    const unknownCoverage = { ...coveredNow, checkupId: "eyes" as CheckupId };
    healthProfile.client.getDueReminders = async () => [
      { userId: "424242", checkupId: unknownCoverage.checkupId },
    ];
    healthProfile.reminders.set("424242", new Set([unknownCoverage.checkupId]));

    await processor.execute();

    expect(sendReminder).not.toHaveBeenCalled();
    expect(healthProfile.reminders.get("424242")).toEqual(new Set());
  });

  it("goes on when a sent reminder can't be deleted", async () => {
    const { processor, healthProfile, sendReminder, logger } = setup();
    healthProfile.client.delReminder = async () => {
      throw new Error("Health profile service: delReminder failed with status 500");
    };

    await processor.execute();

    expect(sendReminder).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it("fails when the service can't be reached", async () => {
    const { processor, healthProfile, sendReminder } = setup();
    healthProfile.state.isDown = true;

    await expect(processor.execute()).rejects.toThrow("getDueReminders");
    expect(sendReminder).not.toHaveBeenCalled();
  });

  it("logs neither users nor check-ups", async () => {
    const { processor, logger } = setup({
      send: async () => {
        throw new TelegramError({ error_code: 500, description: "Internal Server Error" });
      },
    });

    await processor.execute();

    const logged = toLogged(logger);
    expect(logged).toContain("reminders");
    for (const secret of [...userIds, "dentist", "skin"]) expect(logged).not.toContain(secret);
  });
});
