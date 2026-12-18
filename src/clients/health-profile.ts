import axios, { type AxiosRequestConfig } from "axios";
import type { CheckupId } from "../config/preventive-services";

export const ageGroups = ["18-34", "35-59", "60-74", "75+"] as const;
export type AgeGroup = (typeof ageGroups)[number];

// A year, such as "2025", or a half-year, such as "2026-H2".
export type Period = string;

export type Profile = {
  ageGroup: AgeGroup;
  lastCheckups: Partial<Record<CheckupId, Period>>;
  // Returned with the profile; the service ignores it when a profile is sent.
  reminders?: CheckupId[];
};

export type DueReminder = { userId: string; checkupId: CheckupId };

export type Coverage = {
  checkupId: CheckupId;
  coveredNow: boolean;
  coveredFrom: Period | null;
  coveredFromAge: number | null;
  sourceUrl: string;
  sourceCheckedOn: string;
};

export interface IClient {
  getProfile(userId: string): Promise<Profile | null>;
  updateProfile(userId: string, profile: Profile): Promise<Profile | null>;
  delProfile(userId: string): Promise<void>;
  getCoverages(userId: string): Promise<Coverage[] | null>;
  addReminder(userId: string, checkupId: CheckupId): Promise<void>;
  delReminder(userId: string, checkupId: CheckupId): Promise<void>;
  getDueReminders(): Promise<DueReminder[]>;
}

export type HealthProfileClientDeps = {
  baseUrl?: string;
  password?: string;
};

// Its message never holds the URL, because the URL holds the user ID.
export class HealthProfileError extends Error {
  constructor(method: string, status?: number) {
    const reason = status ? `failed with status ${status}` : "could not reach the service";
    super(`Health profile service: ${method} ${reason}`);
    this.name = "HealthProfileError";
  }
}

function createClient({
  baseUrl = process.env.HEALTH_PROFILE_URL as string,
  password = process.env.HEALTH_PROFILE_PASSWORD as string,
}: HealthProfileClientDeps = {}): IClient {
  const httpClient = axios.create({
    baseURL: baseUrl,
    timeout: 5_000,
    auth: { username: "termin-finder", password },
  });

  // Returns null for a 404, and replaces any other error by one without the URL.
  async function send<T>(method: string, config: AxiosRequestConfig): Promise<T | null> {
    try {
      const axiosResponse = await httpClient.request<T>(config);
      return axiosResponse.data;
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 404) return null;
      throw new HealthProfileError(method, status);
    }
  }

  async function getProfile(userId: string): Promise<Profile | null> {
    return send<Profile>("getProfile", { url: `/profiles/${userId}` });
  }

  // Returns the stored profile, with the reminders the service keeps.
  async function updateProfile(userId: string, profile: Profile): Promise<Profile | null> {
    const url = `/profiles/${userId}`;
    return send<Profile>("updateProfile", { method: "PUT", url, data: profile });
  }

  async function delProfile(userId: string): Promise<void> {
    await send("delProfile", { method: "DELETE", url: `/profiles/${userId}` });
  }

  async function getCoverages(userId: string): Promise<Coverage[] | null> {
    return send<Coverage[]>("getCoverages", { url: `/profiles/${userId}/coverage` });
  }

  function toReminderUrl(userId: string, checkupId: CheckupId): string {
    return `/profiles/${userId}/reminders/${checkupId}`;
  }

  async function addReminder(userId: string, checkupId: CheckupId): Promise<void> {
    await send("addReminder", { method: "PUT", url: toReminderUrl(userId, checkupId) });
  }

  async function delReminder(userId: string, checkupId: CheckupId): Promise<void> {
    await send("delReminder", { method: "DELETE", url: toReminderUrl(userId, checkupId) });
  }

  async function getDueReminders(): Promise<DueReminder[]> {
    const dueReminders = await send<DueReminder[]>("getDueReminders", { url: "/reminders/due" });
    return dueReminders ?? [];
  }

  return {
    getProfile,
    updateProfile,
    delProfile,
    getCoverages,
    addReminder,
    delReminder,
    getDueReminders,
  };
}

export const client = createClient();
export default createClient;
