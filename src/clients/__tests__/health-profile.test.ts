import { afterEach, describe, expect, it } from "bun:test";
import createClient, {
  type Coverage,
  type DueReminder,
  HealthProfileError,
  type Profile,
} from "../health-profile";

const userId = "424242";
const password = "fake-password-for-tests-only-0123456789";
const profile: Profile = { ageGroup: "35-59", lastCheckups: { skin: "2025", dentist: "2026-H2" } };

// As in the plan of P02 (docs/specs/002-health-profile-service).
const coverages: Coverage[] = [
  {
    checkupId: "skin",
    coveredNow: false,
    coveredFrom: "2027",
    coveredFromAge: null,
    sourceUrl: "https://www.g-ba.de/downloads/62-492-4074/KFE-RL_2025-12-18_iK-2026-03-12.pdf",
    sourceCheckedOn: "2026-12-17",
  },
];

type Request = { method: string; path: string; authorization: string | null; body: string };

let server: ReturnType<typeof Bun.serve> | undefined;

function setup(response: () => Response) {
  const requests: Request[] = [];
  server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const { pathname } = new URL(req.url);
      const authorization = req.headers.get("authorization");
      requests.push({ method: req.method, path: pathname, authorization, body: await req.text() });
      return response();
    },
  });
  const client = createClient({ baseUrl: `http://127.0.0.1:${server.port}`, password });
  return { client, requests };
}

afterEach(() => {
  server?.stop(true);
});

const basicAuth = `Basic ${Buffer.from(`termin-finder:${password}`).toString("base64")}`;

describe("health profile client", () => {
  it("gets a profile with the password", async () => {
    const { client, requests } = setup(() => Response.json(profile));

    const storedProfile = await client.getProfile(userId);

    expect(storedProfile).toEqual(profile);
    expect(requests).toEqual([
      { method: "GET", path: `/profiles/${userId}`, authorization: basicAuth, body: "" },
    ]);
  });

  it("returns null when there is no profile", async () => {
    const { client } = setup(() => new Response(null, { status: 404 }));

    expect(await client.getProfile(userId)).toBeNull();
    expect(await client.getCoverages(userId)).toBeNull();
  });

  it("sends a profile and returns the stored one", async () => {
    const storedProfile: Profile = { ...profile, reminders: ["dentist"] };
    const { client, requests } = setup(() => Response.json(storedProfile));

    expect(await client.updateProfile(userId, profile)).toEqual(storedProfile);

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: "PUT", path: `/profiles/${userId}` });
    expect(JSON.parse(requests[0].body)).toEqual(profile);
  });

  it("deletes a profile", async () => {
    const { client, requests } = setup(() => new Response(null, { status: 204 }));

    await client.delProfile(userId);

    expect(requests).toMatchObject([{ method: "DELETE", path: `/profiles/${userId}` }]);
  });

  it("gets the coverages", async () => {
    const { client, requests } = setup(() => Response.json(coverages));

    expect(await client.getCoverages(userId)).toEqual(coverages);
    expect(requests).toMatchObject([{ method: "GET", path: `/profiles/${userId}/coverage` }]);
  });

  it("stores and deletes a reminder", async () => {
    const { client, requests } = setup(() => new Response(null, { status: 204 }));

    await client.addReminder(userId, "dentist");
    await client.delReminder(userId, "dentist");

    expect(requests).toMatchObject([
      { method: "PUT", path: `/profiles/${userId}/reminders/dentist` },
      { method: "DELETE", path: `/profiles/${userId}/reminders/dentist` },
    ]);
  });

  it("gets the due reminders", async () => {
    const dueReminders: DueReminder[] = [{ userId, checkupId: "dentist" }];
    const { client, requests } = setup(() => Response.json(dueReminders));

    expect(await client.getDueReminders()).toEqual(dueReminders);
    expect(requests).toMatchObject([{ method: "GET", path: "/reminders/due" }]);
  });

  it("throws an error without the user ID when the service fails", async () => {
    const { client } = setup(() => new Response("boom", { status: 500 }));

    const error = await client.getProfile(userId).catch((err) => err);

    expect(error).toBeInstanceOf(HealthProfileError);
    expect(error.message).toBe("Health profile service: getProfile failed with status 500");
    expect(JSON.stringify(error)).not.toContain(userId);
  });

  it("throws an error without the user ID when the service can't be reached", async () => {
    const client = createClient({ baseUrl: "http://127.0.0.1:9", password });

    const error = await client.delProfile(userId).catch((err) => err);

    expect(error).toBeInstanceOf(HealthProfileError);
    expect(error.message).toBe("Health profile service: delProfile could not reach the service");
    expect(JSON.stringify(error)).not.toContain(userId);
  });
});
