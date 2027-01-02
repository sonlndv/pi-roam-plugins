export const normalized = (value: string) => value.normalize('NFC').trim().toLowerCase();
export const reserved = (value: string) => ['all', 'all projects', 'untagged'].includes(normalized(value));

export function validName(name: string) {
  return (
    name.length <= 64 && !/[\p{Cc}\p{Cs}]/u.test(name) && /[^\s\p{Default_Ignorable_Code_Point}]/u.test(name)
  );
}
