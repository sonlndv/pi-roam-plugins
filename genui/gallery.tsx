import { Button, Field, SearchableDropdown as Picker, TextArea } from "@earendil-works/elanor-react";
import { useRef, useState } from "react";
import { Card } from "./card.tsx";
import { catalog, findExamples, type Example } from "./catalog.ts";
import { Playground } from "./v2/playground.tsx";
import { samples } from "./v2/samples.ts";
import { examples as legacy } from "./dist/examples.ts";
import styles from "./genui.module.css";

const examples = { ...samples, ...legacy };
const groups = [...new Set(catalog.map(item => item.intent))].map(intent => ({
	intent, items: catalog.filter(item => item.intent === intent),
}));

type Popup = { open: boolean; onOpenChange: (open: boolean) => void };
type Edit = { draft: string; applied?: string };

function option(item: Example) {
	return <Picker.Item key={item.key} value={item}>{item.title}<Picker.ItemIndicator /></Picker.Item>;
}

function ExamplePicker({ popup, value, choose }: { popup?: Popup; value: Example; choose: (item: Example) => void }) {
	const [query, search] = useState("");
	const matches = query.trim() ? findExamples(query) : catalog;
	return (
		<Picker.Root<Example>
			items={catalog}
			filteredItems={matches}
			itemToStringLabel={item => item.title}
			value={value}
			autoHighlight
			onInputValueChange={search}
			open={popup?.open}
			onOpenChange={open => {
				if (open) search("");
				popup?.onOpenChange(open);
			}}
			onValueChange={item => { if (item) choose(item); }}
		>
			<Picker.Trigger aria-label="Example">{value.title}<Picker.Icon /></Picker.Trigger>
			<Picker.Portal>
				<Picker.Positioner>
					<Picker.Popup aria-label="Choose an example">
						<Picker.InputGroup>
							<Picker.Input aria-label="Search examples" placeholder="Search examples" />
						</Picker.InputGroup>
						<Picker.Empty>No matching examples</Picker.Empty>
						<Picker.List aria-label="Examples" className={styles.exampleList}>
							{matches !== catalog ? matches.map(option) : groups.map(({ intent, items }) => (
								<Picker.Group key={intent}>
									<Picker.GroupLabel>{intent}</Picker.GroupLabel>
									{items.map(option)}
								</Picker.Group>
							))}
						</Picker.List>
					</Picker.Popup>
				</Picker.Positioner>
			</Picker.Portal>
		</Picker.Root>
	);
}

export function Gallery({ popup }: { popup?: Popup }) {
	const [item, select] = useState(() => catalog.find(item => item.key === (popup ? "v2 · Decisions" : "Choice"))!);
	const [edits, save] = useState<Record<string, Edit>>({});
	const [confirm, setConfirm] = useState(false);
	const summary = useRef<HTMLElement>(null);
	const [version, restart] = useState(0);
	const original = examples[item.key];
	const { draft = original, applied } = edits[item.key] ?? {};
	const source = applied ?? original;
	const label = applied === undefined ? item.capability : "Edited preview";
	const preview = `${item.key}:${version}`;
	function edit(next: Edit) {
		setConfirm(false);
		save(previous => ({ ...previous, [item.key]: next }));
	}
	function run(next?: string) {
		edit({ draft: next ?? original, applied: next });
		restart(v => v + 1);
		summary.current?.focus();
	}
	return (
		<div className={styles.gallery}>
			<div className={styles.actions}>
				<div className={styles.picker}>
					<ExamplePicker popup={popup} value={item} choose={next => { setConfirm(false); select(next); }} />
				</div>
				<Button hierarchy="secondary" onClick={() => restart(v => v + 1)}>Restart</Button>
			</div>
			<div className={styles.capability} role="status">
				{label}{item.format === "ui" && label !== "Local visual" &&
					". Replies stay here. Copy and Open link work only when you choose them."}
			</div>
			{item.format === "JSON" ? (
				<Playground source={source} key={preview} />
			) : (
				<Card source={source} key={preview} sample={applied === undefined ? item.key : null} />
			)}
			<details className={styles.source} onToggle={() => setConfirm(false)}>
				<summary ref={summary}><span>Edit source ({item.format})</span>{draft !== source && " (not run)"}</summary>
				<Field.Root>
					<Field.Label>Playground</Field.Label>
					<TextArea spellCheck={false} monospace rows={10} value={draft} onValueChange={text => edit({ draft: text, applied })} />
				</Field.Root>
				<div className={styles.actions}>
					<Button hierarchy="primary" disabled={draft === source} onClick={() => run(draft)}>Run</Button>
					{(draft !== original || applied !== undefined) && !confirm && (
						<Button hierarchy="tertiary" onClick={() => setConfirm(true)}>Restore original</Button>
					)}
				</div>
				{confirm && <div className={styles.actions}>
					<span role="status">Discard changes to {item.title}?</span>
					<Button autoFocus hierarchy="secondary" onClick={() => {
						setConfirm(false);
						summary.current?.focus();
					}}>Cancel</Button>
					<Button hierarchy="tertiary" onClick={() => run()}>Discard edits</Button>
				</div>}
			</details>
		</div>
	);
}
