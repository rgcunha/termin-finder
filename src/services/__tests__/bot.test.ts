import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Update } from "telegraf/types";
import type { CheckupId, ServiceId } from "../../config/preventive-services";
import createBotService from "../bot";
import type { Answers } from "../checkup-questions";
import type { Reply } from "../commands";
import type { Trends } from "../trend";
import { createFakeTelegram } from "./fake-telegram";

const chatId = 7;
const from = { id: chatId, is_bot: false, first_name: "Anna" };
const privateChat = { id: chatId, type: "private", first_name: "Anna" };
const groupChat = { id: chatId, type: "group", title: "Family" };
const appointment = {
  practiceName: "Praxis 1",
  slots: ["2026-12-17T08:00:00.000+01:00"],
  url: "https://example.test/1",
};

function command(text: string, chat: object = privateChat): Update {
  const entities = [{ type: "bot_command", offset: 0, length: text.length }];
  const message = { message_id: 1, date: 0, chat, from, text, entities };
  return { update_id: 1, message } as Update;
}

function press(action: string, chat: object = privateChat): Update {
  const message = { message_id: 1, date: 0, chat, text: "Pick one" };
  const query = { id: "press-1", from, chat_instance: "1", message, data: action };
  return { update_id: 1, callback_query: query } as Update;
}

let telegram: ReturnType<typeof createFakeTelegram>;
beforeEach(() => {
  telegram = createFakeTelegram();
});
afterEach(() => telegram.stop());

function setup() {
  const commands = {
    start: mock(async (): Promise<Reply> => ({ text: "start reply" })),
    termin: mock(async (): Promise<Reply> => ({ text: "termin reply" })),
    search: mock(
      async (_chatId: string, _serviceId: ServiceId): Promise<Reply> => ({ text: "search reply" })
    ),
    watch: mock(async (): Promise<Reply> => ({ text: "watch reply" })),
    startWatch: mock(
      async (_chatId: string, _serviceId: ServiceId): Promise<Reply> => ({ text: "started" })
    ),
    stopWatch: mock(
      async (_chatId: string, _serviceId: ServiceId): Promise<Reply> => ({ text: "stopped" })
    ),
    stop: mock(async (_chatId: string): Promise<Reply> => ({ text: "stop reply" })),
  };
  const checkups = {
    showCheckups: mock(async (_chatId: string): Promise<Reply> => ({ text: "checkups reply" })),
    decline: mock(async (): Promise<Reply> => ({ text: "declined" })),
    askQuestions: mock(async (): Promise<Reply> => ({ text: "How old are you?" })),
    parseAnswers: mock((answersText: string): Answers | null =>
      answersText === "forged" ? null : { ageGroup: "35-59", periods: [] }
    ),
    answer: mock(
      async (_chatId: string, _answers: Answers): Promise<Reply> => ({ text: "next question" })
    ),
    changeAnswers: mock(async (_chatId: string): Promise<Reply> => ({ text: "How old are you?" })),
    markDone: mock(
      async (_chatId: string, _checkupId: CheckupId): Promise<Reply> => ({ text: "overview" })
    ),
    remind: mock(
      async (_chatId: string, _checkupId: CheckupId): Promise<Reply> => ({ text: "reminded" })
    ),
    unremind: mock(
      async (_chatId: string, _checkupId: CheckupId): Promise<Reply> => ({ text: "unreminded" })
    ),
  };
  const trends: Trends = {
    viruses: [{ virusId: "covid", trend: "rising", measuredOn: "2026-12-06" }],
  };
  const trendService = { getTrends: mock(async (): Promise<Trends | null> => trends) };
  const apiRoot = telegram.apiRoot;
  const now = () => new Date("2026-12-18T10:00:00+01:00");
  const service = createBotService({ commands, checkups, trendService, now, apiRoot });
  return { commands, checkups, trendService, service };
}

const getMethods = () => telegram.calls.map(({ method }) => method);

describe("commands", () => {
  it.each(["start", "termin", "watch", "stop"])("answers /%s", async (name) => {
    const { service } = setup();

    await service.handleUpdate(command(`/${name}`));

    expect(telegram.calls).toEqual([
      {
        method: "sendMessage",
        payload: {
          chat_id: chatId,
          text: `${name} reply`,
          link_preview_options: { is_disabled: true },
        },
      },
    ]);
  });

  it("answers /checkups with the user's overview", async () => {
    const { service, checkups } = setup();

    await service.handleUpdate(command("/checkups"));

    expect(checkups.showCheckups).toHaveBeenCalledWith("7");
    expect(telegram.calls).toMatchObject([
      { method: "sendMessage", payload: { chat_id: chatId, text: "checkups reply" } },
    ]);
  });

  it("answers /trends with the stored trends and a search button", async () => {
    const { service } = setup();

    await service.handleUpdate(command("/trends"));

    expect(telegram.calls[0].payload.text).toContain("• COVID-19: ↗ rising");
    expect(telegram.calls[0].payload.reply_markup).toMatchObject({
      inline_keyboard: [
        [{ text: "🔎 Find a COVID-19 vaccination", callback_data: "termin:covid" }],
      ],
    });
  });

  it("says when there are no trends yet", async () => {
    const { service, trendService } = setup();
    trendService.getTrends.mockImplementation(async () => null);

    await service.handleUpdate(command("/trends"));

    expect(telegram.calls[0].payload.text).toContain("I don't have the virus trends yet");
  });

  it("shows a reply's buttons below each other", async () => {
    const { service, commands } = setup();
    const buttons = [
      { text: "Skin cancer screening", action: "termin:skin" },
      { text: "Dentist check-up", action: "termin:dentist" },
    ];
    commands.termin.mockResolvedValueOnce({ text: "Pick one", buttons });

    await service.handleUpdate(command("/termin"));

    expect(telegram.calls[0].payload.reply_markup).toMatchObject({
      inline_keyboard: [
        [{ text: "Skin cancer screening", callback_data: "termin:skin" }],
        [{ text: "Dentist check-up", callback_data: "termin:dentist" }],
      ],
    });
  });

  it("ignores commands and buttons in groups", async () => {
    const { service, commands } = setup();

    await service.handleUpdate(command("/termin", groupChat));
    await service.handleUpdate(press("done:skin", groupChat));

    expect(commands.termin).not.toHaveBeenCalled();
    expect(commands.stopWatch).not.toHaveBeenCalled();
    expect(telegram.calls).toEqual([]);
  });

  it("survives a command that fails", async () => {
    const { service, commands } = setup();
    commands.termin.mockRejectedValueOnce(new Error("Redis is down"));

    await service.handleUpdate(command("/termin"));
    await service.handleUpdate(command("/termin"));

    expect(getMethods()).toEqual(["sendMessage"]);
  });
});

describe("buttons", () => {
  it("answers the press before it searches the chosen service", async () => {
    const { service, commands } = setup();
    commands.search.mockImplementationOnce(async () => {
      expect(getMethods()).toEqual(["answerCallbackQuery"]);
      return { text: "search reply" };
    });

    await service.handleUpdate(press("termin:skin"));

    expect(commands.search).toHaveBeenCalledWith("7", "skin");
    expect(getMethods()).toEqual(["answerCallbackQuery", "sendMessage"]);
  });

  it.each(["termin:unknown", "watch:toString", "watch", "stop", "done"])(
    "says that %s no longer works",
    async (action) => {
      const { service, commands } = setup();

      await service.handleUpdate(press(action));

      expect(commands.search).not.toHaveBeenCalled();
      expect(commands.startWatch).not.toHaveBeenCalled();
      expect(commands.stop).not.toHaveBeenCalled();
      expect(getMethods()).toEqual(["answerCallbackQuery", "sendMessage"]);
      expect(telegram.calls[1].payload.text).toContain("no longer works");
    }
  );

  it("starts a watch and leaves the list of services in place", async () => {
    const { service, commands } = setup();

    await service.handleUpdate(press("watch:skin"));

    expect(commands.startWatch).toHaveBeenCalledWith("7", "skin");
    expect(getMethods()).toEqual(["answerCallbackQuery", "sendMessage"]);
  });

  it("restarts a watch and replaces the question", async () => {
    const { service, commands } = setup();

    await service.handleUpdate(press("again:skin"));

    expect(commands.startWatch).toHaveBeenCalledWith("7", "skin");
    expect(getMethods()).toEqual(["answerCallbackQuery", "editMessageText"]);
    expect(telegram.calls[1].payload).toMatchObject({
      text: "started",
      link_preview_options: { is_disabled: true },
    });
  });

  it("ends the watch for one service and keeps the links", async () => {
    const { service, commands } = setup();

    await service.handleUpdate(press("done:skin"));

    expect(commands.stopWatch).toHaveBeenCalledWith("7", "skin");
    expect(commands.stop).not.toHaveBeenCalled();
    expect(getMethods()).toEqual(["answerCallbackQuery", "editMessageReplyMarkup", "sendMessage"]);
  });
});

describe("check-up buttons", () => {
  it.each([
    ["checkups:agree", "How old are you?"],
    ["checkups:decline", "declined"],
    ["checkups:change", "How old are you?"],
    ["remind:skin", "reminded"],
    ["unremind:dentist", "unreminded"],
    ["ans:35-59", "next question"],
  ])("answers %s by replacing the message", async (action, text) => {
    const { service } = setup();

    await service.handleUpdate(press(action));

    expect(getMethods()).toEqual(["answerCallbackQuery", "editMessageText"]);
    expect(telegram.calls[1].payload).toMatchObject({ text });
  });

  it("passes the answers on", async () => {
    const { service, checkups } = setup();

    await service.handleUpdate(press("ans:35-59.2025"));

    expect(checkups.parseAnswers).toHaveBeenCalledWith("35-59.2025");
    expect(checkups.answer).toHaveBeenCalledWith("7", { ageGroup: "35-59", periods: [] });
  });

  it("records a check-up in a new message, so the old overview stays", async () => {
    const { service, checkups } = setup();

    await service.handleUpdate(press("been:dentist"));

    expect(checkups.markDone).toHaveBeenCalledWith("7", "dentist");
    expect(getMethods()).toEqual(["answerCallbackQuery", "sendMessage"]);
  });

  it.each(["been:covid", "been:toString", "remind:covid", "unremind:toString"])(
    "says that %s no longer works",
    async (action) => {
      const { service, checkups } = setup();

      await service.handleUpdate(press(action));

      expect(checkups.markDone).not.toHaveBeenCalled();
      expect(checkups.remind).not.toHaveBeenCalled();
      expect(checkups.unremind).not.toHaveBeenCalled();
      expect(telegram.calls[1].payload.text).toContain("no longer works");
    }
  );

  it("says that answers the bot didn't send no longer work", async () => {
    const { service, checkups } = setup();

    await service.handleUpdate(press("ans:forged"));

    expect(checkups.answer).not.toHaveBeenCalled();
    expect(telegram.calls[1].payload.text).toBe(
      "This button no longer works. Send /termin, /watch, /checkups or /trends."
    );
  });
});

describe("messages from the jobs worker", () => {
  it("sends slots with a button to stop", async () => {
    const { service } = setup();

    await service.sendSlots("7", "skin", [appointment]);

    const [{ payload }] = telegram.calls;
    expect(payload.chat_id).toBe("7");
    expect(payload.text).toContain("Skin cancer screening");
    expect(payload.text).toContain("https://example.test/1");
    expect(JSON.stringify(payload.reply_markup)).toContain('"callback_data":"done:skin"');
  });

  it("asks whether to keep checking", async () => {
    const { service } = setup();

    await service.askToWatchAgain("7", "skin");

    const [{ payload }] = telegram.calls;
    expect(payload.text).toContain("Skin cancer screening: your 3 days are over");
    expect(JSON.stringify(payload.reply_markup)).toContain('"callback_data":"again:skin"');
    expect(JSON.stringify(payload.reply_markup)).toContain('"callback_data":"done:skin"');
  });
});

describe("reminders from the jobs worker", () => {
  it("says the check-up is covered again, with a search button", async () => {
    const { service } = setup();

    await service.sendReminder("7", "dentist");

    const [{ method, payload }] = telegram.calls;
    expect(method).toBe("sendMessage");
    expect(payload.chat_id).toBe("7");
    expect(payload.text).toBe(
      "🔔 Dentist check-up: public insurance covers it again. /checkups shows all your check-ups."
    );
    expect(payload.reply_markup).toMatchObject({
      inline_keyboard: [[{ text: "🔎 Find a dentist check-up", callback_data: "termin:dentist" }]],
    });
  });
});

describe("webhook", () => {
  it("answers a button press at the address registered with Telegram", async () => {
    const { service } = setup();
    await service.registerWebhook();
    const { pathname } = new URL(String(telegram.calls[0].payload.url));
    const server = express().use(service.handleWebhook()).listen(0);
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;

    const response = await fetch(`http://127.0.0.1:${port}${pathname}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(press("again:skin")),
    });

    // As the HTTP response, so Telegram gets it at once.
    expect(await response.json()).toMatchObject({ method: "answerCallbackQuery" });
    while (telegram.calls.length < 2) await Bun.sleep(1);
    expect(getMethods()).toEqual(["setWebhook", "editMessageText"]);
    server.close();
  });
});
