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

// Doctolib refused the request, so no more should be sent for a while.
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

  async function searchAvailabilities({
    startDateTime,
    visitMotiveId,
    agendaIds,
    insuranceSector,
    practiceId,
    limit,
  }: AvailabilitySearchParams): Promise<AvailabilitySearchResults> {
    const url = `${baseUrl}/search/availabilities.json`;
    const params = {
      telehealth: false,
      limit,
      start_date_time: startDateTime,
      visit_motive_id: visitMotiveId,
      agenda_ids: agendaIds.join("-"),
      insurance_sector: insuranceSector,
      practice_ids: practiceId,
    };
    try {
      const axiosResponse = await httpClient.get(url, { params });
      return axiosResponse.data;
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 403 || status === 429) throw new DoctolibBlockedError(status);
      throw err;
    }
  }

  return {
    searchAvailabilities,
  };
}

export const client = createClient();
export default createClient;
