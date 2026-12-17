import axios from "axios";
import { version } from "../../package.json";

export type AvailabilitySearchParams = {
  startDateTime: string;
  visitMotiveId: number;
  agendaIds: number[];
  insuranceSector: "public" | "private";
  practiceId: number;
  limit: number;
};

export type AvailabilitySearchResults = {
  availabilities: Availability[];
  total: number;
  next_slot: string | null;
};

export type Availability = {
  date: string;
  slots: string[];
};

export interface IClient {
  searchAvailabilities(params: AvailabilitySearchParams): Promise<AvailabilitySearchResults>;
}

export class DoctolibBlockedError extends Error {
  constructor(status: number) {
    super(`Doctolib refused the request with status code ${status}`);
    this.name = "DoctolibBlockedError";
  }
}

function createClient(baseUrl = process.env.DOCTOLIB_API_URL as string): IClient {
  const httpClient = axios.create({
    timeout: 10_000,
    headers: { "User-Agent": `termin-finder-bot/${version}` },
  });

  function toQueryParams(searchParams: AvailabilitySearchParams): Record<string, unknown> {
    return {
      telehealth: false,
      limit: searchParams.limit,
      start_date_time: searchParams.startDateTime,
      visit_motive_id: searchParams.visitMotiveId,
      agenda_ids: searchParams.agendaIds.join("-"),
      insurance_sector: searchParams.insuranceSector,
      practice_ids: searchParams.practiceId,
    };
  }

  function toClientError(err: unknown): unknown {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (status === 403 || status === 429) return new DoctolibBlockedError(status);
    return err;
  }

  async function searchAvailabilities(
    searchParams: AvailabilitySearchParams
  ): Promise<AvailabilitySearchResults> {
    const url = `${baseUrl}/search/availabilities.json`;
    const params = toQueryParams(searchParams);
    try {
      const axiosResponse = await httpClient.get(url, { params });
      return axiosResponse.data;
    } catch (err) {
      throw toClientError(err);
    }
  }

  return {
    searchAvailabilities,
  };
}

export const client = createClient();
export default createClient;
