export type ServiceId = "skin" | "checkup" | "dentist" | "covid";

// The check-ups that the health profile service knows. Its CheckupId must change with this one.
export type CheckupId = Exclude<ServiceId, "covid">;
export const checkupIds: CheckupId[] = ["skin", "checkup", "dentist"];

export type PreventiveService = {
  id: ServiceId;
  name: string;
  // Where users can search by themselves when the bot can't.
  searchUrl: string;
};

export const preventiveServices: Record<ServiceId, PreventiveService> = {
  skin: {
    id: "skin",
    name: "Skin cancer screening",
    searchUrl: "https://www.doctolib.de/hautarzt/berlin?insuranceSector=public",
  },
  checkup: {
    id: "checkup",
    name: "General check-up",
    searchUrl: "https://www.doctolib.de/allgemeinmedizin/berlin?insuranceSector=public",
  },
  dentist: {
    id: "dentist",
    name: "Dentist check-up",
    searchUrl: "https://www.doctolib.de/zahnarzt/berlin?insuranceSector=public",
  },
  covid: {
    id: "covid",
    name: "COVID-19 vaccination",
    searchUrl:
      "https://www.doctolib.de/search?insuranceSector=public&keyword=impfung-covid-19-corona&location=deutschland-6dfeaeeb-6d31-441b-9dac-c239d3d73393",
  },
};

// Button data comes from outside, so it's checked before use.
export function isServiceId(id: string): id is ServiceId {
  return Object.hasOwn(preventiveServices, id);
}

export function isCheckupId(id: string): id is CheckupId {
  return checkupIds.includes(id as CheckupId);
}
