// Defense in depth for credentials pasted into visible prose. Hide the value and keep the sentence around it.
// Free-form text cannot be guaranteed secret-free.
const HIDDEN = "[redacted]";
const NAMES =
	"(?:password|passwd|passphrase|mật khẩu|secret|token|credential|signature|(?:api|access|private|secret)[ _-]?key)";
// Unquoted, a value runs to the next space: punctuation can be part of a password.
const value = `(?!\\[redacted\\])(?:"(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\\S+)`;
const query = new RegExp(`([?&][\\w.-]*(?:${NAMES}|sig|code)=)[^\\s&#]+`, "giu");
const block = /-----BEGIN[^\n]*?-----[\s\S]*?(?:-----END[^\n]*?-----|$)/g;
const thought = /<\s*(think|thinking|reasoning)\b[^>]*>[\s\S]*?(?:<\s*\/\s*\1\s*>|$)/giu;
const header = /\b((?:proxy-)?authorization|(?:set-)?cookie)(["']?\s*[:=]\s*)[^\n]+/giu;
const bearer = /\b(bearer\s+)[\w.~+/=-]{8,}/giu;
const assigned = new RegExp(`(${NAMES}(?:_\\w+)?["'\`]?\\s*[:=]\\s*)${value}`, "giu");
// In a sentence, only a value with a digit: "the API key is read here" names no key.
const told = new RegExp(`(${NAMES}\\s+(?:is|là)\\s+)(?=\\S*\\d)${value}`, "giu");
const known = /(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{10,}|AKIA[A-Z0-9]{16}|\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const login = /(\b[a-z][a-z\d+.-]*:\/\/)[^\s/@]+@/giu;
const opaque = /[\w+=-]{32,}/g;

export function redact(text: string): string {
	return text
		.replace(thought, "")
		.replace(block, HIDDEN)
		.replace(header, `$1$2${HIDDEN}`)
		.replace(bearer, `$1${HIDDEN}`)
		.replace(known, HIDDEN)
		.replace(login, `$1${HIDDEN}@`)
		.replace(query, `$1${HIDDEN}`)
		.replace(assigned, `$1${HIDDEN}`)
		.replace(told, `$1${HIDDEN}`)
		.replace(opaque, (word) => {
			// Commit hashes, UUIDs and long identifiers are ordinary words in a coding chat.
			if (/^[\da-f]{40}$/i.test(word) || !/\d/.test(word) || !/[a-z]/i.test(word)) return word;
			return !/[_-]/.test(word) || (/[a-z]/.test(word) && /[A-Z]/.test(word)) ? HIDDEN : word;
		});
}
