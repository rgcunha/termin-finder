import { createHash } from "node:crypto";
import Queue from "bull";
import { client as healthProfileClient } from "../clients/health-profile";
import { appointmentService } from "../services/appointments/appointment";
import { watchService } from "../services/appointments/watch";
import { botService } from "../services/bot";
import { logger } from "../services/logger";
import { trendService } from "../services/trends";
import createAppointmentSearchProcessor from "./processors/appointment-search";
import createHealthCheckProcessor from "./processors/health";
import createRemindersProcessor from "./processors/reminders";
import createTrendsProcessor from "./processors/trends";
import {
  HEALTH_SCHEDULE,
  REMINDERS_SCHEDULE,
  type Repeat,
  SEARCH_SCHEDULE,
  TRENDS_RETRY,
  TRENDS_SCHEDULE,
} from "./schedules";

export interface IWorker {
  start(): Promise<void>;
  stop(): Promise<void>;
}

type JobData = Record<string, unknown>;

function createWorker(): IWorker {
  const queues: Queue.Queue[] = [];
  const maxJobsPerWorker = 1;

  function logFailures(queue: Queue.Queue): void {
    queue.on("failed", (job, err) => {
      logger.error(`Job ${job.id} in "${queue.name}" failed`, { error: err.message });
    });
    queue.on("error", (err) => {
      logger.error(`Queue "${queue.name}" error`, { error: err.message });
    });
  }

  function createQueue(
    name: string,
    execute: (job: Queue.Job) => Promise<void>,
    jobOptions: Queue.JobOptions = {}
  ): Queue.Queue {
    const defaultJobOptions = { removeOnComplete: 100, removeOnFail: 100, ...jobOptions };
    const queue = new Queue(name, process.env.REDIS_URL as string, { defaultJobOptions });
    logFailures(queue);
    queue.process(maxJobsPerWorker, execute);
    queues.push(queue);
    return queue;
  }

  function createJobId(data: JobData): string {
    const hash = createHash("sha1").update(JSON.stringify(data)).digest("hex");
    return hash.slice(0, 12);
  }

  async function removeJobs(queue: Queue.Queue, jobs: Queue.JobInformation[]): Promise<void> {
    await Promise.all(jobs.map((job) => queue.removeRepeatableByKey(job.key)));
  }

  // Schedules persist in Redis. Adding the current one again changes nothing, but one with other
  // timing or data would keep running next to it.
  async function schedule(queue: Queue.Queue, data: JobData, repeat: Repeat): Promise<void> {
    const jobId = createJobId(data);
    await queue.add(data, { repeat, jobId });
    const jobs = await queue.getRepeatableJobs();
    const outdatedJobs = jobs.filter((job) => job.id !== jobId || job.cron !== repeat.cron);
    await removeJobs(queue, outdatedJobs);
    logger.info(`"${queue.name}" scheduled: ${repeat.cron}`);
  }

  async function unschedule(queue: Queue.Queue): Promise<void> {
    const jobs = await queue.getRepeatableJobs();
    await removeJobs(queue, jobs);
  }

  async function startAppointmentSearch(): Promise<void> {
    const processor = createAppointmentSearchProcessor({
      appointmentService,
      watchService,
      sendSlots: botService.sendSlots,
      askToWatchAgain: botService.askToWatchAgain,
    });
    const queue = createQueue("appointment search", processor.execute);
    await schedule(queue, {}, SEARCH_SCHEDULE);
  }

  async function startHealthCheck(): Promise<void> {
    const processor = createHealthCheckProcessor();
    const queue = createQueue("health check", processor.execute);
    const url = process.env.URL;
    if (!url) return unschedule(queue);
    await schedule(queue, { url: `${url}/api/health` }, HEALTH_SCHEDULE);
  }

  async function startReminders(): Promise<void> {
    const processor = createRemindersProcessor({
      healthProfileClient,
      sendReminder: botService.sendReminder,
    });
    const queue = createQueue("reminders", processor.execute);
    await schedule(queue, {}, REMINDERS_SCHEDULE);
  }

  // Also once at start without stored trends, so that /trends works on a new setup.
  async function startTrends(): Promise<void> {
    const processor = createTrendsProcessor({ trendService });
    const queue = createQueue("trends", processor.execute, TRENDS_RETRY);
    await schedule(queue, {}, TRENDS_SCHEDULE);
    const trends = await trendService.getTrends();
    if (!trends) await queue.add({});
  }

  async function start(): Promise<void> {
    await startAppointmentSearch();
    await startReminders();
    await startTrends();
    await startHealthCheck();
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
