import type { ServiceId } from "./preventive-services";

export type Practice = {
  serviceId: ServiceId;
  name: string;
  practiceId: number;
  agendaIds: number[];
  visitMotiveId: number;
  bookingUrl: string;
};

// Collected by hand: choose the appointment type on the practice's Doctolib page and copy the IDs
// from the "availabilities" request in the browser's network tab.
export const practices: Practice[] = [
  {
    serviceId: "skin",
    name: "Milana Zarkovic-Savic",
    practiceId: 812011,
    agendaIds: [2707385],
    visitMotiveId: 15878387,
    bookingUrl:
      "https://www.doctolib.de/allgemeinmedizin/berlin/milana-zarkovic-savic?pid=practice-812011",
  },
  {
    serviceId: "skin",
    name: "Katharina Kraft",
    practiceId: 815415,
    agendaIds: [2805858],
    visitMotiveId: 16250139,
    bookingUrl: "https://www.doctolib.de/hautarzt/berlin/katharina-kraft?pid=practice-815415",
  },
  {
    serviceId: "covid",
    name: "Manuela Guggenberger",
    practiceId: 604941,
    agendaIds: [1983055],
    visitMotiveId: 17074808,
    bookingUrl:
      "https://www.doctolib.de/allgemeinmedizin/berlin/manuela-guggenberger?pid=practice-604941",
  },
  {
    serviceId: "covid",
    name: "Praxis am Naturkundemuseum (booster, BioNTech)",
    practiceId: 815556,
    agendaIds: [2613352],
    visitMotiveId: 17432791,
    bookingUrl:
      "https://www.doctolib.de/praxis/berlin/praxis-am-naturkundemuseum?pid=practice-815556",
  },
  {
    serviceId: "covid",
    name: "Praxis am Kleistpark",
    practiceId: 77288,
    agendaIds: [451069],
    visitMotiveId: 9346249,
    bookingUrl:
      "https://www.doctolib.de/allgemeinmedizin/berlin/malik-boettcher?pid=practice-77288",
  },
];
