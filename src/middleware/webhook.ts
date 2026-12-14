import type { Handler } from "express";
import { bot, secretPath } from "../services/bot";

export function telegramWebHook(): Handler {
  return bot.webhookCallback(`/api/hooks/${secretPath}`);
}

export default { telegramWebHook };
