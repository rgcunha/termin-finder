import crypto from "node:crypto";
import { type Context, Markup, Telegraf } from "telegraf";
import { commands } from "./commands";
import { errorMessage, logger } from "./logger";
import { type User, WATCH_DAYS } from "./watch";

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

async function sendMessage(chatId: string, text: string): Promise<void> {
  await bot.telegram.sendMessage(chatId, text, { link_preview_options: { is_disabled: true } });
}

// The buttons run the same commands as /watch and /stop.
async function askToWatchAgain(chatId: string): Promise<void> {
  await bot.telegram.sendMessage(
    chatId,
    `⌛ Your ${WATCH_DAYS} days are over and I found no free slot. Should I keep checking?`,
    Markup.inlineKeyboard([
      Markup.button.callback(`Yes, ${WATCH_DAYS} more days`, "watch"),
      Markup.button.callback("No, stop", "stop"),
    ])
  );
}

function getUser(ctx: Context): User {
  return { id: String(ctx.from?.id), chatId: String(ctx.chat?.id) };
}

async function reply(ctx: Context, text: string): Promise<void> {
  await ctx.reply(text, { link_preview_options: { is_disabled: true } });
}

// Replaces the question with the answer, so that its buttons can't be pressed again.
async function replaceQuestion(ctx: Context, text: string): Promise<void> {
  await ctx.answerCbQuery();
  await ctx.editMessageText(text);
}

bot.start(async (ctx) => reply(ctx, await commands.start()));
bot.command("termin", async (ctx) => reply(ctx, await commands.termin(getUser(ctx))));
bot.command("watch", async (ctx) => reply(ctx, await commands.watch(getUser(ctx))));
bot.command("stop", async (ctx) => reply(ctx, await commands.stop(getUser(ctx))));
bot.action("watch", async (ctx) => replaceQuestion(ctx, await commands.watch(getUser(ctx))));
bot.action("stop", async (ctx) => replaceQuestion(ctx, await commands.stop(getUser(ctx))));

bot.catch((err) => {
  logger.error("Could not answer a command", { error: errorMessage(err) });
});

export { askToWatchAgain, bot, registerWebhook, secretPath, sendMessage };
