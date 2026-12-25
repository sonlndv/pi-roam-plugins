// React Native Web and the chart renderer both accept sRGB hex. Read just
// these roles, not arbitrary host CSS, into cards.
const roles = {
	foreground: "text-primary", foregroundMuted: "text-secondary",
	surface0: "background-canvas", surface1: "background-surface", surface2: "background-fill-secondary",
	border: "border-secondary", accent: "background-fill-primary", accentForeground: "text-on-primary-fill",
	statusSuccess: "text-positive", statusDanger: "text-negative", statusWarning: "text-warning",
};

export function readTheme(element: HTMLElement) {
	const style = getComputedStyle(element);
	const token = (name: string) => style.getPropertyValue(`--semantic-${name}`).trim();
	const colors: Record<string, string> = {};
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (context) {
		// Custom properties can still contain light-dark(). Canvas silently
		// ignores that syntax and reuses its last color (initially black).
		// Let CSS resolve every role in the host scheme in one style pass.
		const probe = document.createElement("span");
		probe.hidden = true;
		probe.style.colorScheme = style.colorScheme;
		const samples = Object.entries(roles).map(([key, role]) => {
			const sample = document.createElement("span");
			sample.style.backgroundColor = token(`color-${role}`);
			probe.append(sample);
			return { key, sample };
		});
		document.body.append(probe);
		try {
			for (const { key, sample } of samples) {
				context.clearRect(0, 0, 1, 1);
				context.fillStyle = "transparent";
				context.fillStyle = getComputedStyle(sample).backgroundColor;
				context.fillRect(0, 0, 1, 1);
				const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
				if (alpha) colors[key] = `#${[r, g, b].map(v => v.toString(16).padStart(2, "0")).join("")}`;
			}
		} finally {
			probe.remove();
		}
	}
	const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
	const size = (name: string) => {
		const value = token(`typography-${name}-font-size`);
		return parseFloat(value) * (value.endsWith("rem") ? rootSize : 1) || undefined;
	};
	return {
		colors,
		dark: (document.documentElement.dataset.colorScheme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark",
		typography: {
			fontFamily: { ui: token("font-family-ui"), mono: token("font-family-code") },
			fontSize: { content: size("ui-primary"), code: size("code-secondary") },
		},
	};
}

export function watchTheme(sync: () => void) {
	const observer = new MutationObserver(sync);
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: [
			"data-color-scheme", "class", "style",
			"data-son-appearance-palette", "data-son-appearance-ui", "data-son-appearance-code",
		],
	});
	const system = matchMedia("(prefers-color-scheme: dark)");
	system.addEventListener("change", sync);
	return () => {
		observer.disconnect();
		system.removeEventListener("change", sync);
	};
}
