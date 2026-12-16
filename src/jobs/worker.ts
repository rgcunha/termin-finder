import { createHash } from "node:crypto";
import Queue from "bull";
import { appointmentService } from "../services/appointment";
import { askToWatchAgain, sendSlots } from "../services/bot";
import { logger } from "../services/logger";
import { TIME_ZONE, WATCH_HOURS, watchService } from "../services/watch";
import createAppointmentSearchProcessor from "./processors/appointment-search";
import createHealthCheckProcessor from "./processors/health";

export interface IWorker {
  start(): Promise<void>;
  stop(): Promise<void>;
}

type JobData = Record<string, unknown>;
type Repeat = Queue.CronRepeatOptions;

const SEARCH_SCHEDULE: Repeat = { cron: `0 ${WATCH_HOURS.join(",")} * * *`, tz: TIME_ZONE };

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
    await queue.add(data, { repeat, jobId });
    for (const existing of await queue.getRepeatableJobs()) {
      if (existing.id !== jobId || existing.cron !== repeat.cron) {
        await queue.removeRepeatableByKey(existing.key);
      }
    }
    logger.info(`"${queue.name}" scheduled: ${repeat.cron}`);
  }

  async function unschedule(queue: Queue.Queue): Promise<void> {
    for (const existing of await queue.getRepeatableJobs()) {
      await queue.removeRepeatableByKey(existing.key);
    }
  }

  async function start(): Promise<void> {
    const search = createAppointmentSearchProcessor({
      appointmentService,
      watchService,
      sendSlots,
      askToWatchAgain,
    });
    const searchQueue = createQueue("appointment search", search.execute);
    await schedule(searchQueue, {}, SEARCH_SCHEDULE);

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
