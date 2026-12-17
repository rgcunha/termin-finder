import axios, { type AxiosRequestConfig } from "axios";
import type { CheckupId } from "../config/preventive-services";

export type AgeGroup = "18-34" | "35-59" | "60-74" | "75+";
export const ageGroups: AgeGroup[] = ["18-34", "35-59", "60-74", "75+"];

// A year, such as "2025", or a half-year, such as "2026-H2".
export type Period = string;

export type Profile = {
  ageGroup: AgeGroup;
  lastCheckups: Partial<Record<CheckupId, Period>>;
};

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
  updateProfile(userId: string, profile: Profile): Promise<void>;
  delProfile(userId: string): Promise<void>;
  getCoverages(userId: string): Promise<Coverage[] | null>;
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

  async function updateProfile(userId: string, profile: Profile): Promise<void> {
    await send("updateProfile", { method: "PUT", url: `/profiles/${userId}`, data: profile });
  }

  async function delProfile(userId: string): Promise<void> {
    await send("delProfile", { method: "DELETE", url: `/profiles/${userId}` });
  }

  async function getCoverages(userId: string): Promise<Coverage[] | null> {
    return send<Coverage[]>("getCoverages", { url: `/profiles/${userId}/coverage` });
  }

  return {
    getProfile,
    updateProfile,
    delProfile,
    getCoverages,
  };
}

export const client = createClient();
export default createClient;
