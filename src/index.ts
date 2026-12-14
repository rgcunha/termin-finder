import { client as redisClient } from "./clients/redis";
import httpServer from "./server";
import { broadcast, registerWebhook } from "./services/bot";
import createLogger from "./services/logger";

const logger = createLogger();

function start(): void {
  // Appointment searches run in the jobs worker (src/jobs), not in this process.
  logger.info("Booting up...");
  registerWebhook().catch((err: Error) => {
    logger.error("Could not register the Telegram webhook", { error: err.message });
  });
  broadcast("Hello 👋");
  httpServer.start();
}

function shutdown(reason: string): void {
  console.log(`Shuting down... reason: ${reason}`);
  broadcast("Going to sleep.. 😴");

  setTimeout(() => {
    httpServer.stop(() => {
      redisClient.disconnect();
      process.exit(0);
    });
  }, 5000);
}

// Bun and Node exit on unhandled rejections; a failed request or message must not stop the service.
process.on("unhandledRejection", (reason) => {
  const error = reason instanceof Error ? reason.message : String(reason);
  logger.error("Unhandled rejection", { error });
});

process.on("SIGINT", () => shutdown("SIGINT")).on("SIGTERM", () => shutdown("SIGTERM"));

start();
