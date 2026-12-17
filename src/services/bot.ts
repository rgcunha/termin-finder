import crypto from "node:crypto";
import type { Handler } from "express";
import { type Context, Markup, Telegraf } from "telegraf";
import type { InlineKeyboardMarkup, Update } from "telegraf/types";
import { isServiceId, preventiveServices, type ServiceId } from "../config/preventive-services";
import type { Appointment } from "./appointment";
import { type Button, commands as defaultCommands, type ICommands, type Reply } from "./commands";
import { errorMessage, logger } from "./logger";
import { formatAppointments } from "./message";
import { WATCH_DAYS } from "./watch";

export type BotService = {
  handleWebhook(): Handler;
  handleUpdate(update: Update): Promise<void>;
  registerWebhook(): Promise<true>;
  sendSlots(chatId: string, serviceId: ServiceId, appointments: Appointment[]): Promise<void>;
  askToWatchAgain(chatId: string, serviceId: ServiceId): Promise<void>;
};

export type BotServiceDeps = {
  commands?: ICommands;
  apiRoot?: string;
};

const NO_PREVIEW = { link_preview_options: { is_disabled: true } };

function createBotService({
  commands = defaultCommands,
  apiRoot = "https://api.telegram.org",
}: BotServiceDeps = {}): BotService {
  const token = process.env.TELEGRAM_BOT_TOKEN as string;
  const bot = new Telegraf<Context>(token, { telegram: { apiRoot } });
  const webhookPath = `/api/hooks/${createSecretPath()}`;

  function createSecretPath(): string {
    return crypto
      .createHash("sha3-256")
      .update(token)
      .update(process.version) // salt
      .digest("hex");
  }

  function handleWebhook(): Handler {
    return bot.webhookCallback(webhookPath);
  }

  async function handleUpdate(update: Update): Promise<void> {
    await bot.handleUpdate(update);
  }

  function registerWebhook(): Promise<true> {
    return bot.telegram.setWebhook(`${process.env.URL}${webhookPath}`);
  }

  async function sendSlots(
    chatId: string,
    serviceId: ServiceId,
    appointments: Appointment[]
  ): Promise<void> {
    const text = formatAppointments(preventiveServices[serviceId], appointments);
    await bot.telegram.sendMessage(chatId, text, {
      ...NO_PREVIEW,
      ...Markup.inlineKeyboard([
        Markup.button.callback("✅ I'm done, stop checking", `done:${serviceId}`),
      ]),
    });
  }

  async function askToWatchAgain(chatId: string, serviceId: ServiceId): Promise<void> {
    const { name } = preventiveServices[serviceId];
    await bot.telegram.sendMessage(
      chatId,
      `⌛ ${name}: your ${WATCH_DAYS} days are over. Should I keep checking for ${WATCH_DAYS} more?`,
      Markup.inlineKeyboard([
        Markup.button.callback(`Yes, ${WATCH_DAYS} more days`, `again:${serviceId}`),
        Markup.button.callback("No, stop", `done:${serviceId}`),
      ])
    );
  }

  function getChatId(ctx: Context): string {
    return String(ctx.chat?.id);
  }

  function toKeyboard(buttons: Button[]): Markup.Markup<InlineKeyboardMarkup> {
    return Markup.inlineKeyboard(
      buttons.map(({ text, action }) => [Markup.button.callback(text, action)])
    );
  }

  async function reply(ctx: Context, { text, buttons = [] }: Reply): Promise<void> {
    const keyboard = buttons.length > 0 ? toKeyboard(buttons) : {};
    await ctx.reply(text, { ...NO_PREVIEW, ...keyboard });
  }

  async function startWatch(ctx: Context, serviceId: ServiceId): Promise<void> {
    await ctx.answerCbQuery();
    await reply(ctx, await commands.startWatch(getChatId(ctx), serviceId));
  }

  // Replaces the question with the answer, so that its buttons can't be pressed again.
  async function watchAgain(ctx: Context, serviceId: ServiceId): Promise<void> {
    const { text } = await commands.startWatch(getChatId(ctx), serviceId);
    await ctx.answerCbQuery();
    await ctx.editMessageText(text, NO_PREVIEW);
  }

  // Only removes the button, so that the booking links stay usable.
  async function stopWatch(ctx: Context, serviceId: ServiceId): Promise<void> {
    const stopReply = await commands.stopWatch(getChatId(ctx), serviceId);
    await ctx.answerCbQuery();
    await ctx.editMessageReplyMarkup(undefined);
    await reply(ctx, stopReply);
  }

  // Answers the press first, because a search can take longer than Telegram waits.
  async function search(ctx: Context, serviceId: ServiceId): Promise<void> {
    await ctx.answerCbQuery();
    await reply(ctx, await commands.search(getChatId(ctx), serviceId));
  }

  async function rejectButton(ctx: Context): Promise<void> {
    await ctx.answerCbQuery();
    await reply(ctx, { text: "This button no longer works. Send /termin or /watch." });
  }

  // Service buttons are named "<action>:<service>".
  function onServiceButton(
    action: string,
    handle: (ctx: Context, serviceId: ServiceId) => Promise<void>
  ): void {
    bot.action(new RegExp(`^${action}:(.+)$`), async (ctx, next) => {
      const serviceId = ctx.match[1];
      if (!isServiceId(serviceId)) return next();
      await handle(ctx, serviceId);
    });
  }

  function addCommands(): void {
    bot.start(async (ctx) => reply(ctx, await commands.start()));
    bot.command("termin", async (ctx) => reply(ctx, await commands.termin()));
    bot.command("watch", async (ctx) => reply(ctx, await commands.watch()));
    bot.command("stop", async (ctx) => reply(ctx, await commands.stop(getChatId(ctx))));
  }

  function addButtons(): void {
    onServiceButton("termin", search);
    onServiceButton("watch", startWatch);
    onServiceButton("again", watchAgain);
    onServiceButton("done", stopWatch);
    // Also buttons of older versions, which didn't name a service.
    bot.on("callback_query", rejectButton);
  }

  // A watch belongs to one chat, and in a group anyone could press its buttons.
  bot.use((ctx, next) => (ctx.chat?.type === "private" ? next() : undefined));
  addCommands();
  addButtons();
  bot.catch((err) => {
    logger.error("Could not answer a command", { error: errorMessage(err) });
  });

  return {
    handleWebhook,
    handleUpdate,
    registerWebhook,
    sendSlots,
    askToWatchAgain,
  };
}

export const botService = createBotService();
export default createBotService;
