import crypto from "node:crypto";
import { type Context, Markup, Telegraf } from "telegraf";
import type { Appointment } from "./appointment";
import { commands } from "./commands";
import { errorMessage, logger } from "./logger";
import { formatAppointments } from "./message";
import { WATCH_DAYS } from "./watch";

const NO_PREVIEW = { link_preview_options: { is_disabled: true } };
const token = process.env.TELEGRAM_BOT_TOKEN as string;

function createSecretPath() {
  return crypto
    .createHash("sha3-256")
    .update(token)
    .update(process.version) // salt
    .digest("hex");
}

const secretPath = createSecretPath();
const bot = new Telegraf<Context>(token);

// Points Telegram at this app's webhook.
function registerWebhook(): Promise<true> {
  return bot.telegram.setWebhook(`${process.env.URL}/api/hooks/${secretPath}`);
}

async function sendSlots(chatId: string, appointments: Appointment[]): Promise<void> {
  await bot.telegram.sendMessage(chatId, formatAppointments(appointments), {
    ...NO_PREVIEW,
    ...Markup.inlineKeyboard([Markup.button.callback("✅ I'm done, stop checking", "done")]),
  });
}

// The buttons run the same commands as /watch and /stop.
async function askToWatchAgain(chatId: string): Promise<void> {
  await bot.telegram.sendMessage(
    chatId,
    `⌛ Your ${WATCH_DAYS} days are over. Should I keep checking for ${WATCH_DAYS} more?`,
    Markup.inlineKeyboard([
      Markup.button.callback(`Yes, ${WATCH_DAYS} more days`, "watch"),
      Markup.button.callback("No, stop", "stop"),
    ])
  );
}

function getChatId(ctx: Context): string {
  return String(ctx.chat?.id);
}

async function reply(ctx: Context, text: string): Promise<void> {
  await ctx.reply(text, NO_PREVIEW);
}

// Replaces the question with the answer, so that its buttons can't be pressed again.
async function replaceQuestion(ctx: Context, text: string): Promise<void> {
  await ctx.answerCbQuery();
  await ctx.editMessageText(text);
}

// Keeps the slots and their booking links, and only removes the button.
async function finish(ctx: Context): Promise<void> {
  const text = await commands.stop(getChatId(ctx));
  await ctx.answerCbQuery();
  await ctx.editMessageReplyMarkup(undefined);
  await reply(ctx, text);
}

// A watch belongs to one chat, and in a group anyone could press its buttons.
bot.use((ctx, next) => (ctx.chat?.type === "private" ? next() : undefined));

bot.start(async (ctx) => reply(ctx, await commands.start()));
bot.command("termin", async (ctx) => reply(ctx, await commands.termin(getChatId(ctx))));
bot.command("watch", async (ctx) => reply(ctx, await commands.watch(getChatId(ctx))));
bot.command("stop", async (ctx) => reply(ctx, await commands.stop(getChatId(ctx))));
bot.action("watch", async (ctx) => replaceQuestion(ctx, await commands.watch(getChatId(ctx))));
bot.action("stop", async (ctx) => replaceQuestion(ctx, await commands.stop(getChatId(ctx))));
bot.action("done", finish);

bot.catch((err) => {
  logger.error("Could not answer a command", { error: errorMessage(err) });
});

export { askToWatchAgain, bot, registerWebhook, secretPath, sendSlots };
