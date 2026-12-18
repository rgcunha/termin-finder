import type { Context, Telegraf } from "telegraf";
import { type CheckupId, isCheckupId } from "../../config/preventive-services";
import type { Checkups } from "../checkups";
import type { Reply } from "../reply";
import { editReply, getChatId, reply } from "./telegram-reply";

export type CheckupButtonsDeps = {
  bot: Telegraf<Context>;
  checkups: Omit<Checkups, "delAnswers">;
};

type Send = (ctx: Context, botReply: Reply) => Promise<void>;

// Registers the buttons of /checkups. Call it before the bot's catch-all for old buttons.
export function addCheckupButtons({ bot, checkups }: CheckupButtonsDeps): void {
  // These replace their message, so that a question can't be answered twice.
  function onCheckupsButton(action: string, getReply: (chatId: string) => Promise<Reply>): void {
    bot.action(action, async (ctx) => {
      await ctx.answerCbQuery();
      await editReply(ctx, await getReply(getChatId(ctx)));
    });
  }

  // Answer buttons are named "ans:<answers so far>".
  function onAnswerButton(): void {
    bot.action(/^ans:(.+)$/, async (ctx, next) => {
      const answers = checkups.parseAnswers(ctx.match[1]);
      if (!answers) return next();
      await ctx.answerCbQuery();
      await editReply(ctx, await checkups.answer(getChatId(ctx), answers));
    });
  }

  // Buttons named "<action>:<check-up>".
  function onCheckupIdButton(
    action: string,
    getReply: (chatId: string, checkupId: CheckupId) => Promise<Reply>,
    send: Send
  ): void {
    bot.action(new RegExp(`^${action}:(.+)$`), async (ctx, next) => {
      const checkupId = ctx.match[1];
      if (!isCheckupId(checkupId)) return next();
      await ctx.answerCbQuery();
      await send(ctx, await getReply(getChatId(ctx), checkupId));
    });
  }

  onCheckupsButton("checkups:agree", () => checkups.askQuestions());
  onCheckupsButton("checkups:decline", () => checkups.decline());
  onCheckupsButton("checkups:change", (chatId) => checkups.changeAnswers(chatId));
  onAnswerButton();
  // "I've been" sends the overview as a new message.
  onCheckupIdButton("been", checkups.markDone, reply);
  // Reminders update the overview they were pressed in.
  onCheckupIdButton("remind", checkups.remind, editReply);
  onCheckupIdButton("unremind", checkups.unremind, editReply);
}
