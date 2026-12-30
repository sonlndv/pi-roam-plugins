// Leave room for rows below a wrapping or multiline header.
export function observeHeading(region: HTMLDivElement | null) {
	const heading = region?.querySelector("thead");
	if (!region || !heading) return;
	const observer = new ResizeObserver(() => {
		// When everything fits there is nothing to pin. Do not let repeated
		// cell labels alter the very height used to decide whether to show them.
		if (!region.hasAttribute("data-pin-heading")) region.setAttribute("data-pin-heading", "");
		const fits = region.scrollHeight <= region.clientHeight;
		region.toggleAttribute("data-pin-heading", fits || heading.offsetHeight <= region.clientHeight / 2);
	});
	observer.observe(heading);
	observer.observe(region);
	return () => observer.disconnect();
}
