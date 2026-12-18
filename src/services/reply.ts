// What a command or button answers: text and, optionally, buttons below it, one per row.
export type Button = { text: string; action: string };
export type Reply = { text: string; buttons?: Button[] };
