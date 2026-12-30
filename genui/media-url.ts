export function mediaAddress(url: string) {
	const address = new URL(url, window.location.href);
	if (address.origin !== window.location.origin || !/^https?:$/.test(address.protocol)) throw new Error("Expected a Pi file address.");
	return address.href;
}
