import { TelegramError } from "telegraf";
import {
  type DueReminder,
  HealthProfileError,
  type IClient as IHealthProfileClient,
} from "../../clients/health-profile";
import { type CheckupId, isCheckupId } from "../../config/preventive-services";
import { logger as defaultLogger, type ILogger } from "../../services/logger";

export type RemindersDeps = {
  healthProfileClient: Pick<IHealthProfileClient, "getDueReminders" | "delReminder">;
  sendReminder: (chatId: string, checkupId: CheckupId) => Promise<void>;
  logger?: Pick<ILogger, "info" | "error">;
};

export interface IRemindersProcessor {
  execute(): Promise<void>;
}

function createRemindersProcessor({
  healthProfileClient,
  sendReminder,
  logger = defaultLogger,
}: RemindersDeps): IRemindersProcessor {
  // The chat is gone for good: the user blocked the bot (403), or it doesn't exist (400).
  function isUnreachable(err: unknown): boolean {
    return err instanceof TelegramError && (err.code === 403 || err.code === 400);
  }

  // Other errors can hold the bot's token in a URL, so only their type is logged.
  function toSafeMessage(err: unknown): string {
    if (err instanceof TelegramError || err instanceof HealthProfileError) return err.message;
    return err instanceof Error ? err.name : "Unknown error";
  }

  // Returns true when the reminder is done with: sent, or never deliverable.
  // The service may know check-ups that this version of the bot can't name.
  async function send({ userId, checkupId }: DueReminder): Promise<boolean> {
    if (!isCheckupId(checkupId)) return true;
    try {
      await sendReminder(userId, checkupId);
      return true;
    } catch (err) {
      if (isUnreachable(err)) return true;
      logger.error("Could not send a reminder", { error: toSafeMessage(err) });
      return false;
    }
  }

  // If this fails, the user may get the same reminder tomorrow, which is accepted.
  async function delReminder({ userId, checkupId }: DueReminder): Promise<void> {
    try {
      await healthProfileClient.delReminder(userId, checkupId);
    } catch (err) {
      logger.error("Could not delete a sent reminder", { error: toSafeMessage(err) });
    }
  }

  async function handle(dueReminder: DueReminder): Promise<boolean> {
    const isDone = await send(dueReminder);
    if (isDone) await delReminder(dueReminder);
    return isDone;
  }

  // One at a time, which stays well within Telegram's limit on messages per second.
  async function execute(): Promise<void> {
    const dueReminders = await healthProfileClient.getDueReminders();
    const results = await Array.fromAsync(dueReminders, handle);
    const doneCount = results.filter(Boolean).length;
    logger.info(`Handled ${doneCount} of ${dueReminders.length} due reminders`);
  }

  return { execute };
}

export default createRemindersProcessor;
