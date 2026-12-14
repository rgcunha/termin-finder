import cluster from "node:cluster";
import throng from "throng";
import { client as redisClient } from "../clients/redis";
import { logger } from "../services/logger";
import { worker } from "./worker";

const workers = process.env.WEB_CONCURRENCY || 1;
const SIGNALS = ["SIGTERM", "SIGINT"] as const;

// Primary process. Under Bun it stays alive after its workers stop, until throng's 5-second
// force kill, so exit as soon as the last worker is gone during a shutdown.
function master(): void {
  let stopping = false;
  for (const signal of SIGNALS) process.once(signal, () => (stopping = true));
  cluster.on("exit", () => {
    if (stopping && Object.keys(cluster.workers ?? {}).length === 0) process.exit(0);
  });
}

async function start(_id: number, disconnect: () => void): Promise<void> {
  // throng forwards SIGTERM/SIGINT to each worker and kills it after 5 seconds.
  const stop = async (signal: string) => {
    logger.info(`worker stopping, reason: ${signal}`);
    await worker.stop();
    // The subscriber store's Redis connection would otherwise keep the process alive.
    await redisClient.disconnect();
    disconnect();
  };
  for (const signal of SIGNALS) process.once(signal, stop);

  try {
    await worker.start();
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    logger.error("worker failed to start", { error });
    process.exit(1);
  }
}

throng({ workers, master, start });
