// today.json and archive.json are made by the generate scripts and are not in
// git. A glob keeps type checks working on a clean checkout; check-daily stops
// a build that would ship without them.
import type { Archive, Today } from "../daily.ts";

const files = import.meta.glob<unknown>("./*.json", { eager: true, import: "default" });

export const today = (files["./today.json"] ?? null) as Today | null;
export const archive = (files["./archive.json"] ?? {}) as Archive;
