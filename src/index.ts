import { client as redisClient } from "./clients/redis";
import httpServer from "./server";
import { broadcast, registerWebhook } from "./services/bot";
import { errorMessage, logger } from "./services/logger";

function start(): void {
  logger.info("Booting up...");
  registerWebhook().catch((err) => {
    logger.error("Could not register the Telegram webhook", { error: errorMessage(err) });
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
  logger.error("Unhandled rejection", { error: errorMessage(reason) });
});

process.on("SIGINT", () => shutdown("SIGINT")).on("SIGTERM", () => shutdown("SIGTERM"));

start();
