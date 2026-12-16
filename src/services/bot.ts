import crypto from "node:crypto";
import { type Context, Telegraf } from "telegraf";
import { commands } from "./commands";
import { errorMessage, logger } from "./logger";
import type { User } from "./watch";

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

function getUser(ctx: Context): User {
  return { id: String(ctx.from?.id), chatId: String(ctx.chat?.id) };
}

async function reply(ctx: Context, text: string): Promise<void> {
  await ctx.reply(text, { link_preview_options: { is_disabled: true } });
}

bot.start(async (ctx) => reply(ctx, await commands.start()));
bot.command("termin", async (ctx) => reply(ctx, await commands.termin(getUser(ctx))));
bot.command("watch", async (ctx) => reply(ctx, await commands.watch(getUser(ctx))));
bot.command("stop", async (ctx) => reply(ctx, await commands.stop(getUser(ctx))));

bot.catch((err) => {
  logger.error("Could not answer a command", { error: errorMessage(err) });
});

export { bot, registerWebhook, secretPath, sendMessage };
