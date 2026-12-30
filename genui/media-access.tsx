import { InlineDisplaySettings } from "./media-display-controls.tsx";
import { Button } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { plugin, useAction } from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { useRef } from "react";
import type { MediaGrant } from "./media-permissions.ts";
import { useMediaAccess, type Permissions } from "./media-watch.ts";
import styles from "./media.module.css";

export const MediaAccessPart = plugin("son.genui").sidePart<undefined>("media-access");

export function restoreMediaFocus(target: HTMLElement | null) {
	const active = document.activeElement;
	if (active === document.body || active?.matches("main[data-command-scope]")) target?.focus();
}

export function GrantDetails({ grant, api, machine, onWithdraw }: {
	grant: MediaGrant;
	api: Permissions;
	machine?: string;
	onWithdraw: () => void;
}) {
	const action = useAction(api);
	const end = grant.until === null ? null : new Date(grant.until);
	async function takeBack() {
		const result = await action.run(ctx => api.revoke({ grantId: grant.id }, ctx));
		if (result.kind === "done") onWithdraw();
	}
	return (
		<div className={styles.details}>
			{machine ? <>
				<strong>{grant.scope === "folder" ? "Folder" : "File"} on <bdi>{machine}</bdi></strong>
				<bdi dir="ltr">{grant.path}</bdi>
			</> : <span>{grant.scope === "folder" ? "Folder" : "File"} access for you in this session.</span>}
			<span>{end ? <>Ends <time dateTime={end.toISOString()}>{end.toLocaleString()}</time></> : "Ends when you take it back."}</span>
			<div className={styles.actions}>
				<Button hierarchy="secondary" density="compact" pending={action.pending} onClick={() => void takeBack()}>Take back access</Button>
			</div>
			{action.error && <span role="alert">Couldn’t confirm withdrawal. Check Media access before trying again.</span>}
		</div>
	);
}

export function MediaAccess({ session }: { session: SessionId }) {
	const access = useMediaAccess(session);
	const machines = useMachines(session);
	const heading = useRef<HTMLHeadingElement>(null);
	const rows = machines.kind === "ready" ? machines.rows : [];
	return (
		<section className={styles.manager} data-genui-access="">
			<InlineDisplaySettings surface="media-access" />
			<h2 ref={heading} tabIndex={-1}>Your media access in this session</h2>
			{!access.api ? <p role="status">{access.message}</p> : access.grants.length === 0 ? <span role="status">No active media access.</span> : <>
				<span>Taking access back stops new previews. Video links already issued may work for up to an hour.</span>
				{access.grants.map(grant => <GrantDetails key={grant.id} grant={grant} api={access.api}
					machine={rows.find(row => row.machine === grant.machine)?.name || grant.machine}
					onWithdraw={() => restoreMediaFocus(heading.current)} />)}
			</>}
		</section>
	);
}
