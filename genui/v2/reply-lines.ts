// Only the join between generated lines may start a new action. Keep embedded
// line breaks as continuations, indented beyond even the two-space annotations.
export function indentLines(text: string): string {
	return text.replace(/\r\n|[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029]/g, "\n    ");
}
