// Wire format of a validated ```genui JSON block. Only data crosses the model boundary.
export type Decision = {
	kind: "decision";
	title: string;
	context?: string;
	history?: string[];
	questions: {
		id: string;
		prompt: string;
		context?: string;
		sensitive?: boolean;
		intent?: "implementation";
		lowRisk?: boolean;
		affects?: string[];
		options: { label: string; detail?: string }[];
		recommended?: string;
		reason?: string;
	}[];
};
export type Plan = {
	kind: "plan";
	title: string;
	context?: string;
	steps: Step[];
	previous?: Step[];
	unresolved?: string[];
};
export type Step = { id: string; title: string; detail?: string; dependsOn?: string[] };
export type Research = {
	kind: "research";
	title: string;
	context?: string;
	findings: {
		id: string;
		claim: string;
		basis: "direct" | "inference" | "conflicting" | "unknown";
		explanation: string;
		sources: { title: string; url?: string; date?: string; note?: string }[];
	}[];
};
export type Cell = string | number | boolean | null;
export type Analysis = {
	kind: "analysis";
	sourceKind?: "query" | "illustration";
	purpose?: "review" | "monitoring";
	title: string;
	context?: string;
	columns: string[];
	rows: Cell[][];
	asOf?: string;
	source?: string;
};
export type Estimate = {
	kind: "estimate";
	id: string;
	title: string;
	unit: string;
	quantity: number | null;
	rate: number;
};
export type Comparison = {
	kind: "comparison";
	id: string;
	title: string;
	estimate: string;
	fixedLabel: string;
	fixed: number;
};
export type Matrix = {
	kind: "matrix";
	id: string;
	title: string;
	columns: string[];
	rows: { criterion: string; values: (string | null)[]; decisive?: boolean }[];
	caveat?: string;
};
export type ItemReview = (Plan | Research) & { id: string };
export type ValueReview = Analysis & { id: string; itemColumn: string; valueColumn: string };
export type CostRule = {
	kind: "lowerCost";
	question: string;
	comparison: string;
	estimateOption: string;
	fixedOption: string;
};
export type EvidenceChart = {
	// Local display state only; rejected by the wire schema.
	failed?: boolean;
	id: string;
	title: string;
	supports: string[];
	table: boolean;
	points: { label: string; value: number | null }[];
};
export type Answer = Omit<Decision, "kind"> & {
	kind: "answer";
	rules?: CostRule[];
	charts?: EvidenceChart[];
	sections: (Estimate | Comparison | Matrix | ValueReview | ItemReview)[];
};
export type Spec = Answer | Decision | Plan | Research | Analysis;
// Internal only: verified fences in one finished answer, never model input.
export type RoundSpec = Spec | { kind: "mixed"; title: string; parts: { block: number; spec: Spec }[] };
export type Fields = Readonly<Record<string, string>>;
export type Reply = { text: string; error?: string };
// One immutable update per user interaction. `library` is personal, shared across views.
export type EditorProps<S extends Spec> = {
	spec: S;
	fields: Fields;
	change: (patch: Fields, mode?: "typing") => void;
	flush?: () => void;
	library: Fields;
	saveView: (name: string, value: string | null) => void;
};
