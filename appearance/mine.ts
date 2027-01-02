import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import { useHeld } from "@earendil-works/pi-roam/v1/web";

/** Keep readiness distinct from a preference's default, including an unset selection. */
export function useMine(key: string | undefined) {
	return useHeld(MyPreferences, key === undefined ? undefined : { key }, ["current"]);
}
