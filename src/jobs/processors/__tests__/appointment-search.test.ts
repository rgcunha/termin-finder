import { describe, expect, it, mock } from "bun:test";
import type Queue from "bull";
import type { Appointment } from "../../../services/appointment";
import createAppointmentSearchProcessor, { formatAppointment } from "../appointment-search";

const job = { id: "1" } as Queue.Job;

function setup(appointments: Appointment[]) {
  const searchVaccinationAppointments = mock(async (_startDate: string) => appointments);
  const broadcast = mock(async (_msg: string) => {});
  const processor = createAppointmentSearchProcessor({
    appointmentService: { searchVaccinationAppointments },
    broadcast,
    today: () => "2026-12-15",
  });
  return { processor, searchVaccinationAppointments, broadcast };
}

const arena: Appointment = {
  placeName: "Arena",
  date: "2026-12-20",
  url: "https://example.test/a",
};
const messe: Appointment = { placeName: "Messe", date: null, url: "https://example.test/m" };
const tegel: Appointment = {
  placeName: "Tegel",
  date: "2026-12-22",
  url: "https://example.test/t",
};

describe("appointment search processor", () => {
  it("searches from today", async () => {
    const { processor, searchVaccinationAppointments } = setup([]);

    await processor.execute(job);

    expect(searchVaccinationAppointments).toHaveBeenCalledWith("2026-12-15");
  });

  it("sends one message per place with a free date", async () => {
    const { processor, broadcast } = setup([arena, messe, tegel]);

    const sent = await processor.execute(job);

    expect(sent).toBe(2);
    expect(broadcast.mock.calls.map(([msg]) => msg)).toEqual([
      formatAppointment(arena),
      formatAppointment(tegel),
    ]);
  });

  it("sends nothing when no place has a free date", async () => {
    const { processor, broadcast } = setup([messe]);

    expect(await processor.execute(job)).toBe(0);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("fails the job when the search fails", async () => {
    const broadcast = mock(async (_msg: string) => {});
    const processor = createAppointmentSearchProcessor({
      appointmentService: {
        searchVaccinationAppointments: async () => {
          throw new Error("Request failed with status code 400");
        },
      },
      broadcast,
    });

    await expect(processor.execute(job)).rejects.toThrow("status code 400");
    expect(broadcast).not.toHaveBeenCalled();
  });
});

describe("formatAppointment", () => {
  it("names the place, the date and the booking link", () => {
    expect(formatAppointment(arena)).toBe(
      "📆 Available slots found at <i>Arena</i> on <b>2026-12-20</b>: https://example.test/a"
    );
  });
});
