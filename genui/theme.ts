// React Native Web and the chart renderer both accept sRGB hex. Read just
// these roles, not arbitrary host CSS, into cards.
const roles = {
	foreground: "text-primary", foregroundMuted: "text-secondary",
	surface0: "background-canvas", surface1: "background-surface", surface2: "background-fill-secondary",
	// Paseo uses one accent both for text on a surface and as a button
	// fill. Pair Pi's readable link color with the canvas it was made for.
	border: "border-secondary", accent: "text-link", accentForeground: "background-canvas",
	statusSuccess: "text-positive", statusDanger: "text-negative", statusWarning: "text-warning",
};

export function readTheme(element: HTMLElement) {
	const style = getComputedStyle(element);
	const token = (name: string) => style.getPropertyValue(`--semantic-${name}`).trim();
	const colors: Record<string, string> = {};
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	// Semantic tokens may still contain light-dark() and calc() with rem.
	// Let CSS resolve colors and font sizes together in the host scheme.
	const probe = document.createElement("span");
	probe.hidden = true;
	probe.style.colorScheme = style.colorScheme;
	const samples = Object.entries(roles).map(([key, role]) => {
		const sample = document.createElement("span");
		const color = token(`color-${role}`);
		// In a side pane Pi may give the track and its card the same fill.
		sample.style.backgroundColor = key === "surface2" && color === token("color-background-surface")
			? `color-mix(in srgb, ${token("color-text-primary")} 10%, ${color})`
			: color;
		probe.append(sample);
		return { key, sample };
	});
	const font = (name: string) => {
		const sample = document.createElement("span");
		sample.style.fontSize = token(`typography-${name}-font-size`);
		probe.append(sample);
		return sample;
	};
	const size = (sample: HTMLElement) => sample.style.fontSize ? parseFloat(getComputedStyle(sample).fontSize) || undefined : undefined;
	const content = font("ui-primary");
	const code = font("code-secondary");
	document.body.append(probe);
	try {
		if (context) {
			for (const { key, sample } of samples) {
				context.clearRect(0, 0, 1, 1);
				context.fillStyle = "transparent";
				context.fillStyle = getComputedStyle(sample).backgroundColor;
				context.fillRect(0, 0, 1, 1);
				const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
				if (alpha) colors[key] = `#${[r, g, b].map(v => v.toString(16).padStart(2, "0")).join("")}`;
			}
		}
		return {
			colors,
			dark: (document.documentElement.dataset.colorScheme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark",
			typography: {
				fontFamily: { ui: token("font-family-ui"), mono: token("font-family-code") },
				fontSize: { content: size(content), code: size(code) },
			},
		};
	} finally {
		probe.remove();
	}
}

export function watchTheme(sync: () => void) {
	const observer = new MutationObserver(sync);
	// Watch only the root, without coupling the bridge to a theme plugin's attributes.
	observer.observe(document.documentElement, { attributes: true });
	const system = matchMedia("(prefers-color-scheme: dark)");
	system.addEventListener("change", sync);
	return () => {
		observer.disconnect();
		system.removeEventListener("change", sync);
	};
}
