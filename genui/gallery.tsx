import { Button, Dropdown, Field, TextArea } from "@earendil-works/elanor-react";
import { useState } from "react";
import { Card } from "./card.tsx";
import { Playground } from "./v2/playground.tsx";
import { samples } from "./v2/samples.ts";
import { examples as legacy } from "./dist/examples.ts";
import styles from "./genui.module.css";

const examples = { ...samples, ...legacy };
const items = Object.keys(examples).map((value) => ({ value, label: value }));

type Popup = { open: boolean; onOpenChange: (open: boolean) => void };
export function Gallery({ popup }: { popup?: Popup }) {
	const [name, setName] = useState(popup ? "v2 · Decisions" : "Choice");
	const [source, setSource] = useState(examples[name]);
	const [preview, setPreview] = useState(source);
	const [version, setVersion] = useState(0);
	function run(next: string) {
		setPreview(next);
		setVersion((v) => v + 1);
	}
	return (
		<div className={styles.gallery}>
			<div className={styles.actions}>
				<div className={styles.picker}>
					<Dropdown.Root<string>
						items={items}
						value={name}
						open={popup?.open}
						onOpenChange={popup?.onOpenChange}
						onValueChange={(key) => {
							if (!key || key === name) return;
							setName(key);
							setSource(examples[key]);
							run(examples[key]);
						}}
					>
						<Dropdown.Trigger aria-label="Example">
							<Dropdown.Value />
							<Dropdown.Icon />
						</Dropdown.Trigger>
						<Dropdown.Portal>
							<Dropdown.Positioner>
								<Dropdown.Popup>
									<Dropdown.List>
										{items.map(({ value }) => (
											<Dropdown.Item key={value} value={value}>
												<Dropdown.ItemText>{value}</Dropdown.ItemText>
												<Dropdown.ItemIndicator />
											</Dropdown.Item>
										))}
									</Dropdown.List>
								</Dropdown.Popup>
							</Dropdown.Positioner>
						</Dropdown.Portal>
					</Dropdown.Root>
				</div>
				<Button hierarchy={source === preview ? "secondary" : "primary"} onClick={() => run(source)}>
					{source === preview ? "Restart" : "Run"}
				</Button>
			</div>
			{Object.hasOwn(samples, name) ? (
				<Playground source={preview} key={version} />
			) : (
				<Card source={preview} key={version} />
			)}
			<Field.Root>
				<Field.Label>Playground</Field.Label>
				<TextArea spellCheck={false} monospace rows={12} value={source} onValueChange={setSource} />
				<Field.Description>Edit the example and press Run. Replies stay in this preview.</Field.Description>
			</Field.Root>
		</div>
	);
}
