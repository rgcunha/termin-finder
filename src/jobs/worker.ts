import { createHash } from "node:crypto";
import Queue from "bull";
import { appointmentService } from "../services/appointment";
import { broadcast } from "../services/bot";
import { logger } from "../services/logger";
import createAppointmentSearchProcessor from "./processors/appointment-search";
import createHealthCheckProcessor from "./processors/health";

export interface IWorker {
  start(): Promise<void>;
  stop(): Promise<void>;
}

type JobData = Record<string, unknown>;
type Repeat = Queue.CronRepeatOptions | Queue.EveryRepeatOptions;

function parseInterval(value: string | undefined): number {
  const interval = Number(value);
  if (!Number.isInteger(interval) || interval <= 0) {
    throw new Error(`FETCH_INTERVAL must be a positive number of milliseconds, got "${value}"`);
  }
  return interval;
}

function createWorker(): IWorker {
  const queues: Queue.Queue[] = [];
  const maxJobsPerWorker = 1;

  function createQueue(name: string, execute: (job: Queue.Job) => Promise<unknown>): Queue.Queue {
    const queue = new Queue(name, process.env.REDIS_URL as string, {
      defaultJobOptions: { removeOnComplete: 100, removeOnFail: 100 },
    });
    queue.on("failed", (job, err) => {
      logger.error(`Job ${job.id} in "${name}" failed`, { error: err.message });
    });
    queue.on("error", (err) => {
      logger.error(`Queue "${name}" error`, { error: err.message });
    });
    queue.process(maxJobsPerWorker, execute);
    queues.push(queue);
    return queue;
  }

  // Repeatable jobs persist in Redis. A schedule is identified by its timing and its data, so
  // adding the current one again is a no-op; every other schedule on the queue is removed.
  async function schedule(queue: Queue.Queue, data: JobData, repeat: Repeat): Promise<void> {
    const jobId = createHash("sha1").update(JSON.stringify(data)).digest("hex").slice(0, 12);
    const timing = "every" in repeat ? String(repeat.every) : repeat.cron;
    await queue.add(data, { repeat, jobId });
    for (const existing of await queue.getRepeatableJobs()) {
      const existingTiming = existing.every ? String(existing.every) : existing.cron;
      if (existing.id !== jobId || existingTiming !== timing) {
        await queue.removeRepeatableByKey(existing.key);
      }
    }
    logger.info(`"${queue.name}" scheduled: ${timing}`);
  }

  async function unschedule(queue: Queue.Queue): Promise<void> {
    for (const existing of await queue.getRepeatableJobs()) {
      await queue.removeRepeatableByKey(existing.key);
    }
  }

  async function start(): Promise<void> {
    const fetchInterval = parseInterval(process.env.FETCH_INTERVAL);

    const search = createAppointmentSearchProcessor({ appointmentService, broadcast });
    const searchQueue = createQueue("appointment search", search.execute);
    await schedule(searchQueue, {}, { every: fetchInterval });

    const health = createHealthCheckProcessor();
    const healthQueue = createQueue("health check", health.execute);
    const url = process.env.URL;
    if (url) await schedule(healthQueue, { url: `${url}/api/health` }, { cron: "* * * * *" });
    else await unschedule(healthQueue);

    logger.info("worker ready");
  }

  async function stop(): Promise<void> {
    await Promise.all(queues.map((queue) => queue.close()));
  }

  return {
    start,
    stop,
  };
}

export const worker = createWorker();
export default createWorker;
