import {
	int, lit, method, nullable, obj, oneOf, Server, union, type Static,
} from "@earendil-works/pi-roam/v1";
import { genui } from "./plugin.ts";

const revision = int({ min: 0, max: Number.MAX_SAFE_INTEGER });
export const MediaEnd = oneOf("hour", "takeBack", "minutes", "hours", "day", "week");
export type MediaEnd = Static<typeof MediaEnd>;
export const DisplayIntent = obj({ revision, mode: oneOf("allowed", "once-in-view") });
export type DisplayIntent = Static<typeof DisplayIntent>;
export const DisplayPolicy = obj({ revision, mode: oneOf("ask", "allowed", "blocked"), until: nullable(int({ min: 0 })) });
export type DisplayPolicy = Static<typeof DisplayPolicy>;
export const defaultDisplay: DisplayPolicy = { revision: 0, mode: "ask", until: null };
export const DisplayChoice = union([
	obj({ expectedRevision: revision, mode: lit("allowed"), end: MediaEnd }),
	obj({ expectedRevision: revision, mode: lit("blocked") }),
]);
export const InlineDisplay = genui.remote("inline-display", {
	version: 1, params: {}, hostAddress: () => Server(), admission: obj({}),
	state: { current: DisplayPolicy }, methods: {
		choose: method(DisplayChoice, DisplayPolicy),
		sync: method(obj({}), obj({ now: int({ min: 0 }), revision })),
	},
});
