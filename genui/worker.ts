import { agentTool, appendedPath, arr, checkValue, contribute, defineFacet, obj, pathBelow, type SessionId, type Static, str, uuidv7 } from "@earendil-works/pi-roam/v1";
import { chord, defineExtension, section, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { MachineUploads, type MachineUploader } from "@earendil-works/pi-roam/v1/worker/environments";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { liveTools } from "./live-state-worker.ts";
import { findExamples } from "./catalog.ts";
import { MediaRequest, MediaSpec, readMedia, RegisterOriginalMedia, RegisterProjectMedia } from "./media.ts";
import { RegisterMediaRequest } from "./media-permissions.ts";
import { genui } from "./plugin.ts";
import { approveAction } from "./v2/approval-worker.ts";
import { recoveryHooks } from "./v2/author-recovery.ts";
import { parameters, parseSpec } from "./v2/spec.ts";
import type { Spec } from "./v2/types.ts";

const instructions = `Use GenUI automatically in finished answers to people when it helps. A request for plain text disables decision cards, visuals and recovery; it does not waive permission gates. No controls in background or agent-to-agent exchanges.
Lead with the conclusion, strongest evidence and any caveat that could reverse it. A static fact needs only prose. Explain a process or structure with a mermaid diagram, compare in a labelled table, show trends in a chart, or use a walkthrough or timeline when useful. For changing consequences show the rule and a calculator if varying an input teaches something. Label illustrations; keep unknowns unknown, never invent personal inputs. An informational comparison is not a choice. Stop when done; don't manufacture follow-ups.
When asking a person to choose (including yes/no, next steps, grill-me and grill-with-docs), use son__genui__decision. Opt in with lowRisk:true on the question only for a harmless reversible standalone choice with short labels. Never for uncertain stakes. Use sensitive:true for deliberate, unpreselected sensitive choices. For implementation choices within an already authorized task, set intent:"implementation" and continue from the submitted choice; do not ask them to repeat it. The original instruction is the authority; the reply selects how, not what additional work is permitted. Group independent questions in one Round (usually 3–5); postpone dependent ones. Use stable IDs and distinct alternatives. Add context where needed. Recommend by exact label with a reason when warranted. Don't add built-in deferrals. Use history for confirmed decisions and affects for topics to revisit after revision; leave deferrals open.
For an action that needs new permission, use the actual approval gate, not an ordinary reply, a pasted receipt or a sensitive discussion card. When a native gate applies (such as badlogic.approvals for bash), let it ask on the parked call; never ask for the same permission first in GenUI. Otherwise use son__genui__approve_action for one concrete, stable, fully scoped tool call: title the action and disclose target/account/environment, all actual non-secret arguments, and consequences. Use explicit immutable targets and version/precondition arguments where needed. Do not use for shell, scripts, indirect calls, vague plans, secret-bearing inputs, or tools that already ask for approval. If the scope cannot be represented faithfully, do not proceed. Approve & proceed runs that invocation through normal Pi gates; do not run it again or ask the person to restate valid approval. After rejection, deferral, expiry, or discussion, do not execute or automatically re-ask. If execution is uncertain, verify the target before any retry.
For a choice with linked evidence or reviews use son__genui__answer instead: one native reply, not separate cards. Put shared evidence once in sections with stable IDs, specific evidence beside its question. Declare links and known rules, not layouts. For standalone review or exploration use son__genui__plan, son__genui__research or son__genui__analysis.
In code mode inspect api("son__genui") and return the tool result to yourself. Copy its entire genui fence VERBATIM once after the readable answer. If unavailable or invalid keep readable prose. No secrets. A selection, review or reply is not permission or proof of action. Never infer answers or submit for anyone.
When asked to show pictures or videos, use the eligible originals, not staged copies. For this session’s uploads use son__genui__media. For existing files inside this conversation’s working folder use son__genui__project_media when explicitly requested. For files outside both use son__genui__original_media. If asked to choose, including at random, pick a suitable file with tools you already have permission to use. Do not ask the reader to pick it. Pass the exact full path, kind, meaningful image alt text or short video label, and optional caption. Tool inputs can appear in history. Avoid sensitive paths and use only public labels and captions. Each reader needs their own Pi Files access and inline display permission.
Use son__genui__request_media only when the person wants to choose privately. Pass the kind and a public description, never a location, URL or permission. Copy each returned genui-media fence verbatim. Place related images and videos together as adjacent top-level fences in the requested order. Images mixed with video form one swipeable carousel. Use captions for labels. Separate unrelated media with prose. At most four media items per answer. Never embed direct paths or outside URLs. When asked to create and show media, use originals produced directly in the working folder. If unavailable, explain the limit. Markdown and other files remain links.
Legacy ui fences are for specialized visuals only. Use Text("**Markdown prose**"), not Markdown(...). Use Progress(50, max:100) for 50%, or Progress(0.5, max:1) for a fraction. Use inline values, one statement per line, named arguments last. No new reply actions, JavaScript, HTML, Load, files, web, project queries or app blocks. Example:
$seats = 10
Card("Example", [Slider($seats, 1, 50, label: "Seats"), Metric("Total", "$" + fmt(12 * $seats))])`;

const descriptions = {
	answer:
		"Guide one choice or Round with evidence in a single reply. Sections: plan, research, analysis by stable item and value columns, matrix with decisive rows and caveat when available in the schema, or illustrative whole-dollar estimate (quantity:null if unknown) and comparison linked by estimate ID. Use lowerCost rules only for price-based advice; omit static advice then. Link optional illustrative charts to required question IDs with supports; prefer table:true for exact values.",
	decision: "Ask one choice or a Round of independent questions. Use stable IDs and distinct single-line labels. Only opt into lowRisk on a harmless, reversible standalone question with 2–3 short options, no extra context, details, history or dependencies.",
	plan: "Offer a plan for review. Keep stable step IDs, dependsOn IDs, prior steps and unresolved comments across revisions.",
	research:
		"Review findings. Explain evidence and limitations; include dates and HTTPS sources when known, both sides of a conflict.",
	analysis:
		"Explore a small, authorized inline snapshot. Supply rows in column order. For previously authorized query results use sourceKind:query, a non-secret source label and asOf. Include only fields safe to show to this whole conversation. For examples use sourceKind:illustration. For monitoring use purpose:monitoring to offer read-only CSV or exported result monitoring. Review and historical tasks use snapshots. Never claim an inline dataset is live.",
};

function authorTool(kind: Spec["kind"]) {
	const schema = parameters[kind];
	return defineTool({
		name: agentTool("son.genui", kind),
		description: descriptions[kind],
		parameters: schema,
		structuredOutputSchema: str(),
		replay: "safe",
		prepareArguments(args) {
			// Reject lossy conversions before Durable can coerce a number, label or sensitive flag.
			const error = checkValue(schema, args);
			if (error) throw new Error(error);
			return args as Static<typeof schema>;
		},
		async execute(args) {
			const source = JSON.stringify({ kind, ...args }).replaceAll("`", "\\u0060");
			// Leave room for the wrapper within code mode's default 10k-token output budget.
			if (source.length > 32_000) throw new Error("Use a smaller card (up to 32,000 characters of JSON).");
			const card = parseSpec(source);
			// Only new tool output needs this check. Older fences without reasons
			// remain readable with their original defaults and receipts.
			if (card.kind === "decision" || card.kind === "answer") {
				for (const q of card.questions) {
					if (q.recommended && !q.reason?.trim()) throw new Error(`${q.id}: give a reason for the recommendation.`);
				}
			}
			const text = `Copy this fenced block VERBATIM once in your final answer unless plain text was requested. Data only; nothing sent.\n\n\`\`\`genui\n${source}\n\`\`\``;
			return { output: [{ type: "text", text }], structuredOutput: text };
		},
	});
}

const catalogTool = defineTool({
	name: agentTool("son.genui", "catalog"),
	description: "Find up to eight gallery examples by intent or component name. Metadata only. Use native tools for replies. Compatibility examples demonstrate older actions, not new replies. The examples do not limit what you can compose.",
	parameters: obj({ query: str({ min: 1, max: 80 }) }),
	structuredOutputSchema: arr(obj({ key: str(), title: str(), intent: str(), format: str(), capability: str() }), { max: 8 }),
	replay: "safe",
	async execute({ query }) {
		const matches = findExamples(query).slice(0, 8);
		return { output: [{ type: "text", text: JSON.stringify(matches) }], structuredOutput: matches };
	},
});

function mediaFence(source: string) {
	const text = `Copy this fenced block VERBATIM into the final answer unless plain text was requested.\n\n\`\`\`genui-media\n${source}\n\`\`\``;
	return { output: [{ type: "text" as const, text }], structuredOutput: text };
}

function requestMediaTool(session: SessionId) {
	return defineTool({
		name: agentTool("son.genui", "request_media"),
		description: "Ask a reader to privately pick and preview an explicitly requested outside-folder image or video. Only a public description, no paths or URLs. Does not grant access.",
		parameters: MediaRequest,
		structuredOutputSchema: str(),
		replay: "safe",
		async execute(args, api, context) {
			if (checkValue(MediaRequest, args)) throw new Error("Expected only the media kind, label and optional caption.");
			const id = await api.memo("media-request-id", uuidv7(), context);
			const source = JSON.stringify({ requestRef: id, ...args }).replaceAll("`", "\\u0060");
			readMedia(source);
			await chord(async ctx => {
				const registry = await ctx.get(RegisterMediaRequest, { workspace: session });
				await registry.register({ id, conversation: conversationKey(api.conversationId), kind: args.kind }, ctx);
			}, context).catch(() => { throw new Error("Media requests are unavailable in this conversation."); });
			return mediaFence(source);
		},
	});
}

const mediaDescriptions = {
	media: "Show an image or video from this session’s uploads. Supply its full uploaded path and an accessible label. Checks scope without reading or copying the file.",
	project_media: "Preview a requested image or video in this conversation’s working folder. Returns a conversation-bound reference. No copy or upload.",
	original_media: "Preview a requested or agent-selected image or video outside the working folder and uploads. For random picks choose the file first with authorized tools. Use its exact full path and a public label. Paths may appear in tool history. No picker or new access.",
};

function mediaTool(route: keyof typeof mediaDescriptions, session: SessionId, uploads: MachineUploader["folder"]) {
	return defineTool({
		name: agentTool("son.genui", route),
		description: mediaDescriptions[route],
		parameters: MediaSpec,
		structuredOutputSchema: str(),
		replay: "safe",
		async execute(args, api, context) {
			const { path, kind, label, caption } = args;
			const source = JSON.stringify(args).replaceAll("`", "\\u0060");
			readMedia(source);
			if (!api.env) throw new Error("Media previews require a conversation with a working machine.");
			const cwd = api.env.cwd;
			const original = route === "original_media";
			if (original) {
				if (/[/\\]/.test(label + (caption ?? ""))) throw new Error("Use a public description without a path or URL.");
			} else {
				const root = await uploads(api.env, context).catch(() => undefined);
				const folder = root && appendedPath(root, session);
				if (!root || !folder) throw new Error("Media scope unavailable on this machine.");
				const names = pathBelow(folder, path);
				const upload = names?.length === 1 && appendedPath(folder, names[0]) === path;
				const project = pathBelow(cwd, path)?.length && !pathBelow(root, path);
				if (route === "media") {
					if (upload) return mediaFence(source);
					if (project) throw new Error("Use son__genui__project_media only if the person explicitly requested this working-folder file.");
					throw new Error("Use a file directly in this session’s uploads. Do not copy files to bypass this limit.");
				}
				if (upload) throw new Error("Use son__genui__media for this session’s uploads.");
				if (!project) throw new Error("Outside this conversation’s working folder. Use son__genui__original_media for an eligible original or son__genui__request_media for a private pick.");
			}
			const id = await api.memo(original ? "original-media-id" : "project-media-id", uuidv7(), context);
			const projectRef = await chord(async ctx => {
				if (ctx.principal?.kind !== "worker" || ctx.principal.session !== session) throw new Error("Wrong worker.");
				const registry = await ctx.get(original ? RegisterOriginalMedia : RegisterProjectMedia, { workspace: session });
				return registry.register({ id, conversation: conversationKey(api.conversationId), cwd, path, kind }, ctx);
			}, context).catch(() => { throw new Error("Media preview unavailable. Check file access and scope."); });
			return mediaFence(JSON.stringify({ projectRef, kind, label, caption }).replaceAll("`", "\\u0060"));
		},
	});
}

export default defineFacet(host => contribute(host, genui.id("tools"), self => {
	const session = self.registry(WorkerRuntime).value.session;
	const machine = self.registry(MachineUploads);
	const uploads: MachineUploader["folder"] = (env, ctx) => machine.value.folder(env, ctx);
	self.contribute(HarnessPlugins, [
		defineExtension({
			name: genui.id("guide"),
			namespace: {
				name: "son__genui",
				description: "Prepare a quick decision, Round, connected answer with evidence, plan, research, analysis or inline media for a person. Search example metadata with catalog.",
			},
			tools: [
				authorTool("decision"),
				approveAction,
				authorTool("plan"),
				authorTool("research"),
				authorTool("analysis"),
				authorTool("answer"),
				catalogTool,
				mediaTool("media", session, uploads),
				mediaTool("project_media", session, uploads),
				mediaTool("original_media", session, uploads),
				requestMediaTool(session),
				...liveTools(session),
			],
			sections: [section("genui", () => instructions)],
			hooks: recoveryHooks(),
		}),
	]);
}));
