import type Queue from "bull";
import { TIME_ZONE } from "../config/time-zone";
import { WATCH_HOURS } from "../services/appointments/watch";

export type Repeat = Queue.CronRepeatOptions;

export const SEARCH_SCHEDULE: Repeat = { cron: `0 ${WATCH_HOURS.join(",")} * * *`, tz: TIME_ZONE };
export const HEALTH_SCHEDULE: Repeat = { cron: "* * * * *" };
export const REMINDERS_SCHEDULE: Repeat = { cron: "0 10 * * *", tz: TIME_ZONE };
// The RKI updates its wastewater data weekly, so once a day is plenty.
export const TRENDS_SCHEDULE: Repeat = { cron: "0 7 * * *", tz: TIME_ZONE };
// A failed download is tried twice more, after 1 and 2 minutes.
export const TRENDS_RETRY: Queue.JobOptions = {
  attempts: 3,
  backoff: { type: "exponential", delay: 60_000 },
};
