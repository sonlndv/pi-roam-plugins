import { useId } from "react";
import styles from "./panel.module.css";

// The exact payload, presented as chat text (not parsed as Markdown).
export function InlineReply({ label, text }: { label: string; text: string }) {
	const id = useId();
	return (
		<div className={styles.replyPreview} role="group" aria-labelledby={id}>
			<small id={id}>{label}</small>
			<pre>{text}</pre>
		</div>
	);
}
