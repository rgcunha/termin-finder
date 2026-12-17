import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Update } from "telegraf/types";
import createBotService from "../bot";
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
    start: mock(async () => "start reply"),
    termin: mock(async (_chatId: string) => "termin reply"),
    watch: mock(async (_chatId: string) => "watch reply"),
    stop: mock(async (_chatId: string) => "stop reply"),
  };
  const service = createBotService({ commands, apiRoot: telegram.apiRoot });
  return { commands, service };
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

  it("ignores commands and buttons in groups", async () => {
    const { service, commands } = setup();

    await service.handleUpdate(command("/termin", groupChat));
    await service.handleUpdate(press("stop", groupChat));

    expect(commands.termin).not.toHaveBeenCalled();
    expect(commands.stop).not.toHaveBeenCalled();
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
  it.each(["watch", "stop"])("replaces the question when %s is pressed", async (action) => {
    const { service } = setup();

    await service.handleUpdate(press(action));

    expect(getMethods()).toEqual(["answerCallbackQuery", "editMessageText"]);
    expect(telegram.calls[1].payload.text).toBe(`${action} reply`);
  });

  it("ends the watch and keeps the links when done is pressed", async () => {
    const { service, commands } = setup();

    await service.handleUpdate(press("done"));

    expect(commands.stop).toHaveBeenCalledWith("7");
    expect(getMethods()).toEqual(["answerCallbackQuery", "editMessageReplyMarkup", "sendMessage"]);
  });
});

describe("messages from the jobs worker", () => {
  it("sends slots with a button to stop", async () => {
    const { service } = setup();

    await service.sendSlots("7", [appointment]);

    const [{ payload }] = telegram.calls;
    expect(payload.chat_id).toBe("7");
    expect(payload.text).toContain("https://example.test/1");
    expect(JSON.stringify(payload.reply_markup)).toContain('"callback_data":"done"');
  });

  it("asks whether to keep checking", async () => {
    const { service } = setup();

    await service.askToWatchAgain("7");

    const [{ payload }] = telegram.calls;
    expect(payload.text).toContain("3 days are over");
    expect(JSON.stringify(payload.reply_markup)).toContain('"callback_data":"watch"');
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
      body: JSON.stringify(press("stop")),
    });

    // As the HTTP response, so Telegram gets it at once.
    expect(await response.json()).toMatchObject({ method: "answerCallbackQuery" });
    while (telegram.calls.length < 2) await Bun.sleep(1);
    expect(getMethods()).toEqual(["setWebhook", "editMessageText"]);
    server.close();
  });
});
