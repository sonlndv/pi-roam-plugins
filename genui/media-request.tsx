import { Button } from "@earendil-works/elanor-react";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { useAction, useHeld, useMe, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { GrantDetails, restoreMediaFocus } from "./media-access.tsx";
import type { MediaGrant, MediaInspection, MediaIssue, MediaQuery } from "./media-permissions.ts";
import { type Permissions, useMediaAccess } from "./media-watch.ts";
import { ReviewMedia } from "./media-review.tsx";
import { mediaAddress } from "./media-url.ts";
import type { PreviewSpec } from "./media.ts";
import type { Target } from "./v2/target.ts";
import styles from "./media.module.css";

type Props = { spec: Extract<PreviewSpec, { requestRef: string }>; target: Target; machine: MachineId };

export function MediaRequestReader({ spec, target, machine }: Props) {
	const me = useMe();
	const permissions = useMediaAccess(target.session);
	const files = useHeld(Files, { workspace: target.session, machine }, ["access"]);
	const machines = useMachines(target.session);
	const selected = machines.kind === "ready" ? machines.rows.find(row => row.machine === machine) : undefined;
	const query = useMemo(() => ({ id: spec.requestRef, conversation: target.conversation, kind: spec.kind, machine }),
		[spec.requestRef, target.conversation, spec.kind, machine]);
	if (!permissions.api) return <small role="status">{permissions.message}</small>;
	if (!me || files.kind === "loading" || machines.kind === "loading") return <small role="status">Checking media access…</small>;
	if (me.kind !== "person" || files.kind !== "ready" || !selected || selected.status !== "ready" || selected.access === "none") {
		return <small role="status">Media request unavailable.</small>;
	}
	return <Request key={JSON.stringify([me.person, files.held.data.access])} {...permissions}
		query={query} workspace={target.session} label={spec.label} machineName={selected.name || machine} />;
}

type RequestProps = {
	api: Permissions;
	workspace: Target["session"];
	query: MediaQuery;
	label: string;
	machineName: string;
	revision: number;
	grants: readonly MediaGrant[];
};
type Decision = Parameters<Permissions["issue"]>[0] | "deny";
type Response = { kind: "sending" | "failed" } | { kind: "issued"; issue: MediaIssue };

const messages = {
	denied: "You denied this request.",
	used: "One-time preview used.",
	active: "Session access allowed.",
	expired: "Access expired. Review again to preview.",
	revoked: "Access taken back. Review again to preview.",
};

function Request({ api, query, workspace, label, machineName, revision, grants }: RequestProps) {
	const { overlap } = useAction(api);
	const { run } = useAction(api);
	const [inspection, inspect] = useState<MediaInspection | null>();
	const [response, respond] = useState<Response>();
	const [attempt, refresh] = useState(0);
	const status = useRef<HTMLSpanElement>(null);
	const refocus = useRef(false);
	const busy = response?.kind === "sending";
	useLayoutEffect(() => {
		let cancelled = false;
		void overlap(ctx => api.inspect(query, ctx)).then(result => {
			if (cancelled) return;
			inspect(result.kind === "done" ? result.value : null);
			respond(previous => previous?.kind === "issued" && (result.kind !== "done" || previous.issue.version !== result.value.version) ? undefined : previous);
		});
		return () => { cancelled = true; };
	}, [api, overlap, query, revision, attempt]);
	useLayoutEffect(() => {
		if (busy || inspection === undefined || !refocus.current) return;
		refocus.current = false;
		restoreMediaFocus(status.current);
	}, [busy, inspection, attempt]);

	async function answer(decision: Decision) {
		if (!inspection || busy) return;
		respond({ kind: "sending" });
		const result = await run(ctx => decision === "deny"
			? api.deny({ ...query, version: inspection.version }, ctx)
			: api.issue(decision, ctx));
		if (result.kind === "busy") return;
		refocus.current = true;
		inspect(undefined);
		respond(result.kind === "failed" ? { kind: "failed" } : result.value ? { kind: "issued", issue: result.value } : undefined);
		refresh(n => n + 1);
	}

	const state = inspection?.status;
	const reviewable = state === "pending" || state === "expired" || state === "revoked";
	const grant = state === "active" ? grants.find(g => g.id === inspection?.grant?.id) : undefined;
	const receipt = response?.kind === "issued" && response.issue.version === inspection?.version ? response.issue : undefined;
	const once = state === "used" && receipt && !receipt.grant;
	function retry() {
		refocus.current = true;
		respond(undefined);
		inspect(undefined);
		refresh(n => n + 1);
	}
	return (
		<>
			<span className={styles.details} ref={status} tabIndex={-1} role="status">
				{busy ? "Updating access…" : inspection === null ? "Media request unavailable."
					: !state || (state === "active" && !grant) ? "Checking media access…"
					: state === "used" && !once ? "One-time preview used. Delivery can’t be confirmed here. Request a new preview to try again."
					: state === "pending" ? `Choose ${query.kind === "image" ? "an image" : "a video"} to preview privately.` : messages[state]}
			</span>
			{inspection === null && !busy && <Button density="compact" hierarchy="secondary" onClick={retry}>Check again</Button>}
			{reviewable && inspection && <>
				{response?.kind === "failed" && <span role="alert">Couldn’t confirm the change. Select the file again to review.</span>}
				<ReviewActions key={inspection.version} {...{ api, query, workspace, machineName, busy }} version={inspection.version} answer={answer} />
			</>}
			{!busy && (once || grant) && <PrivatePreview key={inspection?.version} {...{ api, query, label, grant, receipt, retry }} />}
			{grant && !busy && <GrantDetails {...{ grant, api }} onWithdraw={() => restoreMediaFocus(status.current)} />}
		</>
	);
}

function ReviewActions({ api, query, workspace, machineName, version, busy, answer }:
	Pick<RequestProps, "api" | "query" | "workspace" | "machineName"> & { version: number; busy: boolean; answer: (decision: Decision) => void }) {
	const sheet = useSheet();
	const review = useRef<HTMLButtonElement>(null);
	function show() {
		sheet.open("review", { ended: () => requestAnimationFrame(() => {
			restoreMediaFocus(review.current);
		}) });
	}
	return (
		<div className={styles.actions}>
			<Button ref={review} density="compact" hierarchy="secondary" disabled={busy} onClick={show}>Review…</Button>
			<Button density="compact" hierarchy="tertiary" disabled={busy} onClick={() => answer("deny")}>Deny</Button>
			{sheet.isOpen("review") && <ReviewMedia {...{ api, workspace, machineName, query, version }} close={sheet.close}
				issue={decision => {
					if (!sheet.isOpen("review")) return;
					sheet.close();
					answer(decision);
				}} />}
		</div>
	);
}

function PrivatePreview({ api, query, label, grant, receipt, retry }: Pick<RequestProps, "api" | "query" | "label"> & { grant?: MediaGrant; receipt?: MediaIssue; retry: () => void }) {
	const { overlap } = useAction(api);
	const [url, show] = useState<string | null>();
	const [loaded, ready] = useState(false);
	const video = useRef<HTMLVideoElement>(null);
	const grantId = grant?.id;
	useLayoutEffect(() => {
		let cancelled = false;
		void overlap(async ctx => {
			const result = receipt ?? (grantId ? await api.reopen(query, ctx) : undefined);
			return result && result.grant?.id === grantId ? mediaAddress(result.url) : null;
		}).then(result => {
			if (!cancelled) show(result.kind === "done" ? result.value : null);
		});
		return () => { cancelled = true; };
	}, [api, query, overlap, receipt, grantId]);
	useLayoutEffect(() => {
		const player = video.current;
		return () => {
			if (!player) return;
			player.pause();
			player.removeAttribute("src");
			player.load();
		};
	}, [url]);
	if (url === null) return <>
		<small role="status">Preview unavailable. {grant ? "Check access to the original file." : "Request a new preview to try again."}</small>
		{grant && <Button density="compact" hierarchy="secondary" onClick={retry}>Retry preview</Button>}
	</>;
	return <>
		{!loaded && <small role="status">Loading {query.kind}…</small>}
		{url && (query.kind === "image"
			? <img alt={label} src={url} decoding="async" onLoad={() => ready(true)} onError={() => show(null)} />
			: <video ref={video} aria-label={label} src={url} controls playsInline preload="metadata" onLoadedMetadata={() => ready(true)} onError={() => show(null)} />)}
	</>;
}
