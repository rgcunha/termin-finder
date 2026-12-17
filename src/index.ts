import { client as redisClient } from "./clients/redis";
import httpServer from "./server";
import { botService } from "./services/bot";
import { errorMessage, logger } from "./services/logger";

function start(): void {
  logger.info("Booting up...");
  botService.registerWebhook().catch((err) => {
    logger.error("Could not register the Telegram webhook", { error: errorMessage(err) });
  });
  httpServer.start();
}

function shutdown(reason: string): void {
  console.log(`Shuting down... reason: ${reason}`);
  httpServer.stop(() => {
    redisClient.disconnect();
    process.exit(0);
  });
}

// Bun and Node exit on unhandled rejections; a failed request or message must not stop the service.
process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled rejection", { error: errorMessage(reason) });
});

process.on("SIGINT", () => shutdown("SIGINT")).on("SIGTERM", () => shutdown("SIGTERM"));

start();
