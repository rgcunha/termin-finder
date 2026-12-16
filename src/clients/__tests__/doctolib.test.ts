import { afterEach, describe, expect, it } from "bun:test";
import { version } from "../../../package.json";
import createClient, { type AvailabilitySearchParams, DoctolibBlockedError } from "../doctolib";

const params: AvailabilitySearchParams = {
  startDateTime: "2026-12-16T09:00:00.000Z",
  visitMotiveId: 15,
  agendaIds: [21, 22],
  practiceId: 31,
  insuranceSector: "public",
  limit: 5,
};

// Trimmed copy of a real response.
const body = {
  availabilities: [
    {
      date: "2026-12-16",
      slots: ["2026-12-16T11:30:00.000+01:00"],
      substitution: null,
      appointment_request_slots: [],
    },
    { date: "2026-12-17", slots: [] },
  ],
  total: 1,
  reason: null,
  next_slot: null,
  draft: null,
};

let server: ReturnType<typeof Bun.serve> | undefined;

function setup(response: Response) {
  const requests: { url: URL; userAgent: string | null }[] = [];
  server = Bun.serve({
    port: 0,
    fetch(req) {
      requests.push({ url: new URL(req.url), userAgent: req.headers.get("user-agent") });
      return response;
    },
  });
  return { client: createClient(`http://localhost:${server.port}`), requests };
}

afterEach(() => {
  server?.stop(true);
});

describe("doctolib client", () => {
  it("requests the availabilities of one practice and returns them", async () => {
    const { client, requests } = setup(Response.json(body));

    const results = await client.searchAvailabilities(params);

    expect(results).toEqual(body);
    expect(requests).toHaveLength(1);
    const { url } = requests[0];
    expect(url.pathname).toBe("/search/availabilities.json");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      telehealth: "false",
      limit: "5",
      start_date_time: "2026-12-16T09:00:00.000Z",
      visit_motive_id: "15",
      agenda_ids: "21-22",
      insurance_sector: "public",
      practice_ids: "31",
    });
  });

  it("identifies itself as a bot", async () => {
    const { client, requests } = setup(Response.json(body));

    await client.searchAvailabilities(params);

    expect(requests[0].userAgent).toBe(`termin-finder-bot/${version}`);
  });

  it.each([403, 429])("reports status %d as blocked", async (status) => {
    const { client } = setup(new Response(null, { status }));

    await expect(client.searchAvailabilities(params)).rejects.toBeInstanceOf(DoctolibBlockedError);
  });

  it("passes other errors on", async () => {
    const { client } = setup(new Response(null, { status: 500 }));

    const error = await client.searchAvailabilities(params).catch((err) => err);

    expect(error).not.toBeInstanceOf(DoctolibBlockedError);
    expect(error.message).toContain("500");
  });
});
