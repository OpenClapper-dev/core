// Text review (#538): the shape of one proposed change and of one entry of the word list.

/** What a text is, by its job on screen. */
export type TextKind = "label" | "hint" | "tooltip" | "empty" | "toast" | "confirm" | "error" | "status";

export interface TextChange {
  /** Stable: the owner strikes a proposal by naming it (S-014, P-003, A-001, D-002). */
  id: string;
  /** The part of the app, the table's group (Files, Shot, Timeline, …). */
  area: string;
  /** The place in the user's terms. */
  where: string;
  /** `path:line`, several separated by ", " when one phrase stands in several places. */
  file: string;
  kind: TextKind;
  /** The text today; " / " separates the texts of a grouped entry. */
  old: string;
  /** The proposed text, or null: the text goes. */
  to: string | null;
  /** The job it does, or why it goes. */
  why: string;
}

export interface Word {
  id: string;
  /** The one thing that has several names. */
  thing: string;
  /** The names in use, with how many texts carry each (S: Studio and design system, P: phone). */
  words: string;
  /** The proposed word or rule; null: a question to the owner, nothing proposed. */
  use: string | null;
  note: string;
}
