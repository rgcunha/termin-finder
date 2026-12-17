import type { Handler } from "express";
import { botService } from "../services/bot";

export function telegramWebHook(): Handler {
  return botService.handleWebhook();
}

export default { telegramWebHook };
