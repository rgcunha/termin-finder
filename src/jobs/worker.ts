import Queue from "bull";
import { appointmentService } from "../services/appointment";
import { broadcast } from "../services/bot";
import { logger } from "../services/logger";
import createAppointmentSearchProcessor from "./processors/appointment-search";
import createHealthCheckProcessor from "./processors/health";

export const QUEUE_NAMES = {
  appointmentSearch: "appointment search",
  healthCheck: "health check",
} as const;

export interface IWorker {
  start(): Promise<void>;
  stop(): Promise<void>;
  enqueueJob(jobData: Record<string, unknown>, queueName: string): Promise<Queue.Job>;
  queues: Map<string, Queue.Queue>;
}

const JOB_OPTIONS: Queue.JobOptions = {
  removeOnComplete: 100,
  removeOnFail: 100,
  timeout: 60_000,
};

function parseInterval(value: string | undefined): number {
  const interval = Number(value);
  if (!Number.isInteger(interval) || interval <= 0) {
    throw new Error(`FETCH_INTERVAL must be a positive number of milliseconds, got "${value}"`);
  }
  return interval;
}

function createWorker(): IWorker {
  const queues = new Map<string, Queue.Queue>();
  const maxJobsPerWorker = 1;

  function createQueue(name: string): Queue.Queue {
    const queue = new Queue(name, process.env.REDIS_URL as string);
    queue.on("failed", (job, err) => {
      logger.error(`Job ${job.id} in "${name}" failed`, { error: err.message });
    });
    queue.on("error", (err) => {
      logger.error(`Queue "${name}" error`, { error: err.message });
    });
    queues.set(name, queue);
    return queue;
  }

  async function enqueueJob(
    jobData: Record<string, unknown>,
    queueName: string,
    jobOptions?: Queue.JobOptions
  ): Promise<Queue.Job> {
    const queue = queues.get(queueName);
    if (!queue) throw new Error(`Queue ${queueName} does not exist`);
    const job = await queue.add(jobData, { ...JOB_OPTIONS, ...jobOptions });
    logger.info(`Job ${job.id} added to work queue: ${queueName}`);
    return job;
  }

  // Repeatable jobs are stored in Redis and outlive the process. Remove the old schedule first,
  // so a changed interval replaces it instead of running alongside it.
  async function schedule(
    queueName: string,
    jobData: Record<string, unknown>,
    repeat: Queue.CronRepeatOptions | Queue.EveryRepeatOptions
  ): Promise<void> {
    const queue = queues.get(queueName);
    if (!queue) throw new Error(`Queue ${queueName} does not exist`);
    for (const existing of await queue.getRepeatableJobs()) {
      await queue.removeRepeatableByKey(existing.key);
    }
    await enqueueJob(jobData, queueName, { repeat });
  }

  async function start(): Promise<void> {
    const fetchInterval = parseInterval(process.env.FETCH_INTERVAL);

    const search = createAppointmentSearchProcessor({ appointmentService, broadcast });
    createQueue(QUEUE_NAMES.appointmentSearch).process(maxJobsPerWorker, search.execute);
    await schedule(QUEUE_NAMES.appointmentSearch, {}, { every: fetchInterval });

    const health = createHealthCheckProcessor();
    createQueue(QUEUE_NAMES.healthCheck).process(maxJobsPerWorker, health.execute);
    if (process.env.URL) {
      await schedule(
        QUEUE_NAMES.healthCheck,
        { url: `${process.env.URL}/api/health` },
        { cron: "* * * * *" }
      );
    }

    logger.info(`worker ready, searching every ${fetchInterval} ms`);
  }

  async function stop(): Promise<void> {
    await Promise.all([...queues.values()].map((queue) => queue.close()));
  }

  return {
    queues,
    start,
    stop,
    enqueueJob,
  };
}

export const worker = createWorker();
export default createWorker;
