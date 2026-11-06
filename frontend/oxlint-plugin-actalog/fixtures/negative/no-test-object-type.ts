type Local = { value: string };
export type Exported = { value: number };
interface LocalInterface {
  value: string;
}
export interface ExportedInterface extends LocalInterface {
  other: number;
}
export type Combined = Local | Exported;
export type Parenthesized = { value: string };
