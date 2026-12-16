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
  {
    name: "Praxis am Naturkundemuseum (booster, BioNTech)",
    purpose: "covid-vaccination",
    practiceId: 815556,
    agendaIds: [2613352],
    visitMotiveId: 17432791,
    bookingUrl:
      "https://www.doctolib.de/praxis/berlin/praxis-am-naturkundemuseum?pid=practice-815556",
  },
  {
    name: "Praxis am Kleistpark",
    purpose: "covid-vaccination",
    practiceId: 77288,
    agendaIds: [451069],
    visitMotiveId: 9346249,
    bookingUrl:
      "https://www.doctolib.de/allgemeinmedizin/berlin/malik-boettcher?pid=practice-77288",
  },
];
