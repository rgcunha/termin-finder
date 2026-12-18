import { describe, expect, it } from "bun:test";
import { REMINDERS_SCHEDULE, SEARCH_SCHEDULE } from "../schedules";

describe("schedules", () => {
  it("sends reminders every day at 10:00 Berlin time", () => {
    expect(REMINDERS_SCHEDULE).toEqual({ cron: "0 10 * * *", tz: "Europe/Berlin" });
  });

  it("searches for watches at 9:00, 13:00 and 18:00 Berlin time", () => {
    expect(SEARCH_SCHEDULE).toEqual({ cron: "0 9,13,18 * * *", tz: "Europe/Berlin" });
  });
});
