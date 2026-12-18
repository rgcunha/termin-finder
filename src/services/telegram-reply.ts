import { type Context, Markup } from "telegraf";
import type { InlineKeyboardMarkup } from "telegraf/types";
import type { Button, Reply } from "./commands";

export function getChatId(ctx: Context): string {
  return String(ctx.chat?.id);
}

export const NO_PREVIEW = { link_preview_options: { is_disabled: true } };

// One button per row.
export function toKeyboard(buttons: Button[]): Markup.Markup<InlineKeyboardMarkup> {
  return Markup.inlineKeyboard(
    buttons.map(({ text, action }) => [Markup.button.callback(text, action)])
  );
}

function toExtra({ buttons = [] }: Reply) {
  const keyboard = buttons.length > 0 ? toKeyboard(buttons) : {};
  return { ...NO_PREVIEW, ...keyboard };
}

export async function reply(ctx: Context, botReply: Reply): Promise<void> {
  await ctx.reply(botReply.text, toExtra(botReply));
}

// Replaces the message whose button was pressed, so that its old buttons can't be pressed again.
export async function editReply(ctx: Context, botReply: Reply): Promise<void> {
  await ctx.editMessageText(botReply.text, toExtra(botReply));
}
