export type Union = { value: string } | null;
export type Intersection = { value: string } & { other: number };
export type ArrayType = { value: string }[];
export type Handler = (input: string) => void;
