type Capability = "Native reply" | "Local visual" | "Compatibility";
export type Example = {
	key: string;
	title: string;
	intent: string;
	format: "JSON" | "ui";
	capability: Capability;
};

function group(intent: string, capability: Capability, ...keys: string[]): Example[] {
	return keys.map(key => ({
		key,
		title: key.replace(/^v2 · /, "").replaceAll("-", " "),
		intent,
		format: capability === "Native reply" ? "JSON" : "ui",
		capability,
	}));
}

export const catalog = [
	...group("Ask for a choice", "Native reply", "Quick choice", "v2 · Decisions", "Connected answer"),
	...group("Review evidence", "Native reply", "v2 · Plan review", "v2 · Research", "v2 · Analysis"),
	...group("Compare options", "Local visual", "Compare", "Compare-conditions", "Compare-three", "Entity", "Entity-list",
		"Benchmark", "Benchmark-context", "Benchmark-runs-list", "Estimate", "Estimate-points", "Swatches", "Swatches-long-names"),
	...group("Show trends", "Local visual", "Chart", "Chart-area", "Chart-forecast", "Chart-funnel", "Chart-heatmap",
		"Chart-pie", "Chart-radar", "Chart-scatter", "CalendarHeatmap-short", "Gauge", "Metric", "SegmentedBar",
		"SegmentedBar-status", "Sparkline", "Treemap", "Treemap-tree", "Waterfall"),
	...group("Explore data", "Local visual", "Table", "EditableTable", "KeyValue", "Json", "Tree", "Slider", "Stepper",
		"Select", "Input", "Toggle", "OptionCards-multi"),
	...group("Explain a process", "Local visual", "Diagram", "Diagram-flow", "Diagram-sequence", "Steps", "Walkthrough",
		"Flashcards", "Quiz", "Timeline", "Transcript-text", "Code", "Diff", "Details", "Sources", "Sources-chips"),
	...group("Track progress", "Local visual", "Board", "Calendar", "Checklist", "Progress", "Roadmap", "Roadmap-sprint",
		"Roadmap-year", "Status", "Timer", "Acceptance-checklist", "Acceptance-evidence", "Dependencies-list",
		"Logs-lines", "Pipeline-stages", "Provenance-deploy", "Tests"),
	...group("Arrange content", "Local visual", "Card", "Stack", "Row", "Grid", "Tabs", "List-dots", "Badge", "Callout",
		"Divider", "Icon", "Text"),
	...group("Inspect legacy actions", "Compatibility", "Button", "Button-destructive", "Carousel", "Choice", "DateInput",
		"Decision", "Decision-percent", "Draft", "Draft-long", "Findings", "Findings-ship", "FollowUps", "Form",
		"List", "ListEditor", "OptionCards", "Other", "Plan", "Radio", "Rating", "Swatches-picker", "TextArea"),
];

export function findExamples(query: string) {
	const term = query.trim().toLowerCase();
	if (!term) return [];
	const exact = catalog.find(item => item.key.toLowerCase() === term);
	const matches = catalog.filter(item => item !== exact &&
		[item.title, item.key, item.intent, item.capability].some(text => text.toLowerCase().includes(term)));
	return exact ? [exact, ...matches] : matches;
}
