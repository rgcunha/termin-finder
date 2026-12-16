import crypto from "node:crypto";
import { type Context, Telegraf } from "telegraf";
import { commands } from "./commands";
import { errorMessage, logger } from "./logger";
import { type User, userService } from "./user";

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

async function broadcast(msg: string): Promise<void> {
  const users = await userService.getUsers();
  const results = await Promise.allSettled(
    users.map((user) =>
      bot.telegram.sendMessage(user.chatId, msg, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      })
    )
  );
  const failed = results.filter((result) => result.status === "rejected").length;
  if (failed > 0) logger.warn(`Message failed for ${failed} of ${users.length} subscribers`);
}

function getUser(ctx: Context): User {
  return { id: String(ctx.from?.id), chatId: String(ctx.chat?.id) };
}

async function reply(ctx: Context, text: string): Promise<void> {
  await ctx.reply(text, { link_preview_options: { is_disabled: true } });
}

function unsubscribeNotifications(ctx: Context) {
  const userId = String(ctx.from?.id);
  userService.delUser(userId);
  ctx.reply("No longer searching for appointments...");
}

bot.start(async (ctx) => reply(ctx, await commands.start()));
bot.command("termin", async (ctx) => reply(ctx, await commands.termin(getUser(ctx))));
bot.command("stop", unsubscribeNotifications);

bot.catch((err) => {
  logger.error("Could not answer a command", { error: errorMessage(err) });
});

export { bot, broadcast, registerWebhook, secretPath };
