import { describe, expect, it, mock } from "bun:test";
import type Queue from "bull";
import type { Appointment } from "../../../services/appointment";
import createAppointmentSearchProcessor, { formatAppointment } from "../appointment-search";

const job = { id: "1" } as Queue.Job;

function setup(search: () => Promise<Appointment[]>) {
  const broadcast = mock(async (_msg: string) => {});
  const processor = createAppointmentSearchProcessor({
    appointmentService: { searchVaccinationAppointments: search },
    broadcast,
  });
  return { processor, broadcast };
}

const first: Appointment = {
  practiceName: "Praxis 1",
  start: "2026-12-20T08:00:00.000+01:00",
  url: "https://example.test/1",
};
const second: Appointment = { ...first, practiceName: "Praxis 2" };

describe("appointment search processor", () => {
  it("sends one message listing every slot", async () => {
    const { processor, broadcast } = setup(async () => [first, second]);

    expect(await processor.execute(job)).toBe(2);
    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith(
      `${formatAppointment(first)}\n${formatAppointment(second)}`
    );
  });

  it("sends nothing when there are no slots", async () => {
    const { processor, broadcast } = setup(async () => []);

    expect(await processor.execute(job)).toBe(0);
    expect(broadcast).not.toHaveBeenCalled();
  });
});
