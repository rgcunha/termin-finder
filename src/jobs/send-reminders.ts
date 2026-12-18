// Sends the due reminders once, outside the 10:00 schedule: for a demo, with the health profile
// service started on a chosen date (HEALTH_PROFILE_TODAY). It messages real users.
import { client as healthProfileClient } from "../clients/health-profile";
import { botService } from "../services/bot";
import { errorMessage, logger } from "../services/logger";
import createRemindersProcessor from "./processors/reminders";

const processor = createRemindersProcessor({
  healthProfileClient,
  sendReminder: botService.sendReminder,
});

try {
  await processor.execute();
} catch (err) {
  logger.error("Could not send the reminders", { error: errorMessage(err) });
  process.exitCode = 1;
}
