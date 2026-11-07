import { createStart as start } from "@tanstack/react-start";
export const instance = start(() => ({ requestMiddleware: [] }));
export const missing = start(() => ({}));
