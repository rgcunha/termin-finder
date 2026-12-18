import crypto from "node:crypto";
import type { Handler } from "express";
import { type Context, Markup, Telegraf } from "telegraf";
import type { Update } from "telegraf/types";
import {
  type CheckupId,
  isServiceId,
  preventiveServices,
  type ServiceId,
} from "../config/preventive-services";
import type { Appointment } from "./appointment";
import { addCheckupButtons } from "./checkup-buttons";
import { toFindButton } from "./checkup-overview";
import { type Checkups, checkups as defaultCheckups } from "./checkups";
import { commands as defaultCommands, type ICommands } from "./commands";
import { errorMessage, logger } from "./logger";
import { formatAppointments } from "./message";
import { getChatId, NO_PREVIEW, reply, toKeyboard } from "./telegram-reply";
import { trendService as defaultTrendService, type TrendService } from "./trends";
import { toTrendsReply } from "./trends-reply";
import { WATCH_DAYS } from "./watch";

export type BotService = {
  handleWebhook(): Handler;
  handleUpdate(update: Update): Promise<void>;
  registerWebhook(): Promise<true>;
  sendSlots(chatId: string, serviceId: ServiceId, appointments: Appointment[]): Promise<void>;
  askToWatchAgain(chatId: string, serviceId: ServiceId): Promise<void>;
  sendReminder(chatId: string, checkupId: CheckupId): Promise<void>;
};

export type BotServiceDeps = {
  commands?: ICommands;
  checkups?: Omit<Checkups, "delAnswers">;
  trendService?: Pick<TrendService, "getTrends">;
  now?: () => Date;
  apiRoot?: string;
};

function createBotService({
  commands = defaultCommands,
  checkups = defaultCheckups,
  trendService = defaultTrendService,
  now = () => new Date(),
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
    const button = { text: "✅ I'm done, stop checking", action: `done:${serviceId}` };
    await bot.telegram.sendMessage(chatId, text, { ...NO_PREVIEW, ...toKeyboard([button]) });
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

  // Says what insurance covers, not that the user should go.
  async function sendReminder(chatId: string, checkupId: CheckupId): Promise<void> {
    const { name } = preventiveServices[checkupId];
    const text = `🔔 ${name}: public insurance covers it again. /checkups shows all your check-ups.`;
    const keyboard = toKeyboard([toFindButton(checkupId)]);
    await bot.telegram.sendMessage(chatId, text, { ...NO_PREVIEW, ...keyboard });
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
    await reply(ctx, {
      text: "This button no longer works. Send /termin, /watch, /checkups or /trends.",
    });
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
    bot.command("checkups", async (ctx) => reply(ctx, await checkups.showCheckups(getChatId(ctx))));
    bot.command("trends", async (ctx) => {
      await reply(ctx, toTrendsReply(await trendService.getTrends(), now()));
    });
    bot.command("stop", async (ctx) => reply(ctx, await commands.stop(getChatId(ctx))));
  }

  function addButtons(): void {
    onServiceButton("termin", search);
    onServiceButton("watch", startWatch);
    onServiceButton("again", watchAgain);
    onServiceButton("done", stopWatch);
    addCheckupButtons({ bot, checkups });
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
    sendReminder,
  };
}

export const botService = createBotService();
export default createBotService;
