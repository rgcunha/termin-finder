import type Queue from "bull";
import { TIME_ZONE, WATCH_HOURS } from "../services/watch";

export type Repeat = Queue.CronRepeatOptions;

export const SEARCH_SCHEDULE: Repeat = { cron: `0 ${WATCH_HOURS.join(",")} * * *`, tz: TIME_ZONE };
export const HEALTH_SCHEDULE: Repeat = { cron: "* * * * *" };
export const REMINDERS_SCHEDULE: Repeat = { cron: "0 10 * * *", tz: TIME_ZONE };
