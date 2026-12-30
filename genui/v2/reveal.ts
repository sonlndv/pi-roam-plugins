export function revealIfObscured(target: HTMLElement, block: ScrollLogicalPosition = "center") {
	if (document.activeElement !== target) return;
	const { left, width, top, bottom } = target.getBoundingClientRect();
	const visible = (y: number) => target.contains(document.elementFromPoint(left + width / 2, y));
	// Pi's jump and share controls can cover a line while both edges are clear.
	const height = bottom - top;
	const covered = [0.2, 0.5, 0.8].some(fraction => {
		const y = top + height * fraction;
		return !visible(y) || !target.contains(document.elementFromPoint(left + width - 8, y));
	});
	if (covered || !visible(top + 1) || !visible(bottom - 1)) {
		target.scrollIntoView({ block });
	}
}

// The transcript can pin its end about 200 ms after layout.
export function revealAfterPin(target: HTMLElement, reason: "conflict" | "review") {
	const scope = new AbortController();
	const { signal } = scope;
	if (reason === "conflict") {
		const timer = window.setTimeout(() => {
			scope.abort();
			revealIfObscured(target);
		}, 250);
		const stop = () => {
			clearTimeout(timer);
			scope.abort();
		};
		for (const type of ["pointerdown", "wheel"]) {
			document.addEventListener(type, stop, { capture: true, passive: true, signal });
		}
		target.addEventListener("blur", stop, { signal });
		target.addEventListener("keydown", stop, { signal });
		return stop;
	}

	// A zoom or palette change can resize the transcript without resizing the editor.
	const pane = target.closest<HTMLElement>("[data-transcript-scroller]");
	let timer: number;
	let first = true;
	let following = true;
	const cancel = () => clearTimeout(timer);
	const pause = () => {
		following = false;
		cancel();
	};
	const resume = () => { following = true; };
	for (const type of ["wheel", "touchmove"]) {
		(pane ?? target).addEventListener(type, pause, { capture: true, passive: true, signal });
	}
	document.addEventListener("pointerdown", event => event.target === pane ? pause() : cancel(), { capture: true, signal });
	// Switching windows blurs the field without moving focus inside Pi.
	let leftEditor = false;
	target.addEventListener("blur", () => {
		cancel();
		leftEditor = document.activeElement !== target;
	}, { signal });
	target.addEventListener("focus", () => {
		if (leftEditor) resume();
		if (following) recheck();
	}, { signal });
	target.addEventListener("input", resume, { signal });

	function recheck() {
		cancel();
		timer = window.setTimeout(() => {
			// The jump button may not appear until after scrolling. If there
			// isn't room above it, go straight to the lower edge instead.
			const clearance = parseFloat(getComputedStyle(target).scrollMarginBlockEnd);
			if (!pane || pane.clientHeight >= target.offsetHeight + clearance) {
				revealIfObscured(target, "start");
			}
			target.style.scrollMarginBlockEnd = "4px";
			revealIfObscured(target, "end");
			target.style.removeProperty("scroll-margin-block-end");
		}, 250);
	}
	const observer = new ResizeObserver(() => {
		if (pane) target.style.setProperty("--review-pane", pane.clientHeight + "px");
		if (!following || document.activeElement !== target) return;
		if (first) target.scrollIntoView({ block: "center" });
		first = false;
		recheck();
	});
	observer.observe(target);
	if (pane) observer.observe(pane);
	return () => {
		cancel();
		scope.abort();
		observer.disconnect();
		target.style.removeProperty("--review-pane");
	};
}
