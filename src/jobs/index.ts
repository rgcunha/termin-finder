import { client as redisClient } from "../clients/redis";
import { errorMessage, logger } from "../services/logger";
import { worker } from "./worker";

async function shutdown(signal: string): Promise<void> {
  logger.info(`worker stopping, reason: ${signal}`);
  try {
    // Waits for a running job to finish, so it isn't left stalled and run again.
    await worker.stop();
    // Closes the subscriber store's connection cleanly instead of dropping it on exit.
    await redisClient.disconnect();
  } catch (err) {
    logger.error("worker did not stop cleanly", { error: errorMessage(err) });
    process.exitCode = 1;
  } finally {
    process.exit();
  }
}

process.once("SIGTERM", shutdown).once("SIGINT", shutdown);

worker.start().catch((err) => {
  logger.error("worker failed to start", { error: errorMessage(err) });
  process.exit(1);
});
