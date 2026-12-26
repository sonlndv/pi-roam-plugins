export const normalized = (value: string) => value.normalize('NFC').trim().toLowerCase();
export const reserved = (value: string) => ['all', 'all projects', 'untagged'].includes(normalized(value));
