import { int, nullable, obj, oneOf, opt, plugin, type Static } from "@earendil-works/pi-roam/v1";

export const appearance = plugin("son.appearance");

// Keep the original declarations so an upgrade can read the person's existing choices.
const LEGACY_PALETTES = ["default", "obsidian", "paper"] as const;
export const INTERFACE_FONTS = ["default", "geist"] as const;
export const CODE_FONTS = ["default", "geist-mono"] as const;
export const Palette = appearance.preference<(typeof LEGACY_PALETTES)[number]>("palette", {
	version: 1,
	schema: oneOf(...LEGACY_PALETTES),
	default: "default",
});
export const InterfaceFont = appearance.preference<(typeof INTERFACE_FONTS)[number]>("interface-font", {
	version: 1,
	schema: oneOf(...INTERFACE_FONTS),
	default: "default",
});
export const CodeFont = appearance.preference<(typeof CODE_FONTS)[number]>("code-font", {
	version: 1,
	schema: oneOf(...CODE_FONTS),
	default: "default",
});

// Signature shares Continuity's colors but keeps its stored identity on unrelated edits.
export const THEMES = ["default", "bloom", "moss", "tide", "ember", "iris"] as const;
export const PALETTES = [...THEMES, "signature"] as const;
const STORED_PALETTES = [...PALETTES, "harbor", "paper", "obsidian"] as const;
export const ACCENTS = ["default", "teal", "cobalt", "plum"] as const;
export const limits = { chat: { min: 12, max: 20 }, uiSize: { min: 12, max: 17 }, codeSize: { min: 11, max: 18 } };
export const UI_CHOICES = [...INTERFACE_FONTS, 'system', 'calibri'] as const;
export const MONO_CHOICES = [...CODE_FONTS, 'system-mono'] as const;
export const READING_FONTS = ['default', 'ui', 'serif', 'geist', 'system', 'calibri'] as const;
export const SYNTAX = ['default', 'contrast'] as const;
export const ACCENT_CHOICES = [...ACCENTS, 'red'] as const;
const Choice = obj({
	palette: oneOf(...STORED_PALETTES),
	ui: oneOf(...UI_CHOICES),
	code: oneOf(...MONO_CHOICES),
	accent: oneOf(...ACCENT_CHOICES),
	reading: opt(oneOf(...READING_FONTS)),
	syntax: opt(oneOf(...SYNTAX)),
	chat: int(limits.chat),
	uiSize: int(limits.uiSize),
	codeSize: int(limits.codeSize),
});
type StoredSelection = Static<typeof Choice>;
type PaletteId = (typeof PALETTES)[number];
export type Selection = Required<StoredSelection> & {
	palette: PaletteId;
	retired?: Exclude<StoredSelection["palette"], PaletteId>;
};

// Before the reading selector, any custom typography linked prose to the interface.
function legacyReading(value: StoredSelection) {
  return value.ui !== 'default' || value.code !== 'default' || value.chat !== defaults.chat ||
    value.uiSize !== defaults.uiSize || value.codeSize !== defaults.codeSize ? 'ui' : 'default';
}

export function displayed(saved: StoredSelection): Selection {
  const { palette, reading = legacyReading(saved), syntax = 'default' } = saved;
  if (palette === 'harbor' || palette === 'paper' || palette === 'obsidian')
    return { ...saved, reading, syntax, palette: 'default', retired: palette };
  return { ...saved, reading, syntax, palette };
}

export function storedSelection(value: Selection): StoredSelection {
  const { retired, reading, syntax, ...stored } = value;
  return {
    ...stored,
    palette: stored.palette === 'default' ? retired ?? stored.palette : stored.palette,
    ...(reading === legacyReading(value) ? {} : { reading }),
    ...(syntax === 'default' ? {} : { syntax }),
  };
}

export type Look = Pick<Selection, 'palette' | 'ui' | 'code' | 'accent' | 'reading' | 'syntax'>;
export type Sizes = Pick<Selection, keyof typeof limits>;
export const defaults: Sizes = { chat: 16, uiSize: 14, codeSize: 14 };

// Only null reads legacy keys. An explicit reset, like any other Apply, is a complete value.
export const Active = appearance.preference<StoredSelection | null>("active", {
	version: 1,
	schema: nullable(Choice),
	default: null,
});

export const messages = appearance.messages({
	en: {
    inbox: 'Inbox',
    pinned: 'Pinned',
    unpinProject: 'Unpin',
    projects: 'Projects',
    recent: 'Recent chats',
    recentEmpty: 'No chats yet',
    unreadEmpty: 'No unread chats',
    pinProject: 'Pin',
    projectPinName: (name: string) => 'Pin ' + name,
    projectUnpinName: (name: string) => 'Unpin ' + name,
    reorderProjects: 'Arrange projects…',
    projectOrderTitle: 'Arrange projects',
    moveUp: 'Move up',
    moveDown: 'Move down',
    projectUp: (name: string) => 'Move ' + name + ' up',
    projectDown: (name: string) => 'Move ' + name + ' down',
    resetProjectOrder: 'Restore alphabetical order',
    notSaved: 'Your changes are visible here but could not be saved on this device.',
    createSection: "New section",
    moveSection: "File in section…",
		look: 'Themes and text',
		typeSearch: 'Fonts, reading, syntax highlighting, colors and accents',
		changeAppearance: "Change themes and text…",
		recentChats: "Home and recent chats",
		title: "ThemUI",
		aiTools: "AI & tools guide",
		back: "Back to editing",
		tabActions: "Tab actions",
		openTabs: (count: number) => "Tabs · " + count,
		keep: "Keep tab open",
		keepShort: "Keep",
		preview: "Preview",
		unseen: "New",
		closeTab: "Close",
		closeOthers: "Close others",
		closeRight: "Close to the right",
		closeAll: "Close all",
	},
});
