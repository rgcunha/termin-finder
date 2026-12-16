export type Practice = {
  name: string;
  purpose: "flu-vaccination";
  practiceId: number;
  agendaIds: number[];
  visitMotiveId: number;
  bookingUrl: string;
};

// Where users can search by themselves when the bot can't.
export const SEARCH_URL = "https://www.doctolib.de/grippeimpfung/berlin";

// Collected by hand: choose the appointment type on the practice's Doctolib page and copy the IDs
// from the "availabilities" request in the browser's network tab.
export const practices: Practice[] = [];
