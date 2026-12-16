export type Practice = {
  name: string;
  purpose: "covid-vaccination";
  practiceId: number;
  agendaIds: number[];
  visitMotiveId: number;
  bookingUrl: string;
};

// Where users can search by themselves when the bot can't.
export const SEARCH_URL =
  "https://www.doctolib.de/search?insuranceSector=public&keyword=impfung-covid-19-corona&location=deutschland-6dfeaeeb-6d31-441b-9dac-c239d3d73393";

// Collected by hand: choose the appointment type on the practice's Doctolib page and copy the IDs
// from the "availabilities" request in the browser's network tab.
export const practices: Practice[] = [
  {
    name: "Manuela Guggenberger",
    purpose: "covid-vaccination",
    practiceId: 604941,
    agendaIds: [1983055],
    visitMotiveId: 17074808,
    bookingUrl:
      "https://www.doctolib.de/allgemeinmedizin/berlin/manuela-guggenberger?pid=practice-604941",
  },
];
