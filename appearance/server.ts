import { serveDevice } from "./device/service.ts";
import { serveSections } from "./navigation/section-store.ts";
import { serveNavigation } from "./navigation/services.ts";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Active, CodeFont, InterfaceFont, Palette } from "./plugin.ts";

export default defineFacet((host, self) => {
	serveNavigation(host, self);
	serveDevice(host, self);
	serveSections(host, self);
	self.contribute(Preferences, [Palette, InterfaceFont, CodeFont, Active]);
});
