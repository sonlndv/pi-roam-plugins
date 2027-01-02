import { Button, IconButton, Input } from '@earendil-works/elanor-react';
import {
  AddIcon,
  CloseIcon,
  DeleteIcon,
  EditIcon,
  SheetFrame,
  useNarrowViewport,
  CheckIcon,
  ArrowBackIcon,
} from '@earendil-works/pi-roam/v1/web';
import { useEffect, useRef, useState } from 'react';
import type { Item } from './library.ts';
import { composing } from './composing.ts';
import { rebaseSelection } from './tag-draft.ts';
import { normalized, reserved, validName } from './names.ts';
import type { Library } from './library.ts';
import styles from './tags.module.css';

type Props = {
  library: Library;

  save: (next: Library) => Promise<string>;
  busy: boolean;
  close: () => void;
};
type Tag = Library['views'][number];
const sorted = (rows: Library['views']) => [...rows].sort((a, b) => a.label.localeCompare(b.label));

function newTag(name: string): Tag {
  return { id: crypto.randomUUID().replaceAll('-', ''), label: name.trim(), projects: [] };
}
function NameField({
  tags,
  initial,
  onCancel,
  commit,
  busy,
  confirm,
}: {
  tags: Library['views'];
  initial?: Tag;
  onCancel: () => void;
  commit: (t: Tag) => void;
  busy: boolean;
  confirm: string;
}) {
  const [name, setName] = useState(initial?.label ?? '');
  const value = normalized(name);
  const issue = name && !validName(name) ? 'Enter a visible tag name.' : reserved(value)
    ? 'That name is used by the tag filter.'
    : tags.some((t) => t.id !== initial?.id && normalized(t.label) === value)
      ? 'That tag already exists.'
      : '';
  return (
    <form
      className={styles.newLine}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && value && !issue) commit(initial ? { ...initial, label: name.trim() } : newTag(name));
      }}
    >
      <div className={styles.horizontal}>
        <Input
          autoFocus
          aria-label="Tag name"
          placeholder="Tag name"
          data-new-name=""
          maxLength={64}
          value={name}
          disabled={busy}
          onValueChange={setName}
        />
        <Button hierarchy="secondary" type="submit" data-confirm-name="" disabled={!value || !!issue || busy}>
          {confirm}
        </Button>
        <IconButton aria-label="Cancel name change" type="button" hierarchy="tertiary" onClick={onCancel}>
          <CloseIcon />
        </IconButton>
      </div>
      {issue && (
        <div className={styles.hint} role="alert">
          {issue}
        </div>
      )}
    </form>
  );
}
export function ProjectEditor({
  item,
  library,
  busy,
  save,
  back,
  connected,
}: Omit<Props, 'close'> & { item: Item; back: () => void; connected: boolean }) {
  // A tick saves at once. Until its answer, choices and revision are frozen together, so a remote write never replaces
  // them. What cannot be saved now, without a connection or after a change elsewhere, stays here with a Save button.
  const narrow = useNarrowViewport();
  const [draft, setDraft] = useState<{ base: Library; chosen: string[] }>();
  const base = draft?.base ?? library;
  const selected = base.views.filter((t) => t.projects.includes(item.id)).map((t) => t.id);
  const chosen = draft?.chosen ?? selected;
  const unchanged = (ids: string[]) => ids.length === selected.length && selected.every((id) => ids.includes(id));
  const changed = !unchanged(chosen);
  const [added, setAdded] = useState<Tag[]>([]);
  const [error, setError] = useState('');
  // 'next': saved, and choices made meanwhile follow once the library has that save.
  const [saving, setSaving] = useState<'now' | 'next'>();
  const queue = useRef<{ chosen: string[]; tags: Tag[]; after: number }>(undefined);
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const tags = sorted([...base.views, ...added]);
  const term = normalized(query);
  const current = tags.find((t) => normalized(t.label) === term);
  const matching = tags.filter((t) => normalized(t.label).includes(term));
  const conflict = !saving && base.revision !== library.revision;
  const duplicate = added.some(
    (a) => chosen.includes(a.id) && base.views.some((t) => normalized(t.label) === normalized(a.label)),
  );
  const invalid = !validName(query) || reserved(term);
  function create() {
    if (!term || current || invalid) return;
    const t = newTag(query);
    choose([...chosen, t.id], [...added, t]);
    input.current?.focus();
  }
  function toggle(id: string) {
    choose(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id], added);
  }
  function choose(next: string[], tags: Tag[]) {
    setQuery('');
    setError('');
    setAdded(tags);
    setDraft(!saving && unchanged(next) && !tags.length ? undefined : { base, chosen: next });
    if (saving) queue.current = { chosen: next, tags, after: base.revision };
    else if (connected && !conflict) void apply(base, next, tags);
  }
  async function apply(from: Library, ids: string[], tags: Tag[]) {
    const next = [...from.views, ...tags.filter((t) => ids.includes(t.id))].map((t) => {
      const yes = ids.includes(t.id);
      if (yes === t.projects.includes(item.id)) return t;
      return { ...t, projects: yes ? [...t.projects, item.id] : t.projects.filter((p) => p !== item.id) };
    });
    setSaving('now');
    const result = await save({ revision: from.revision, views: next });
    if (!result && queue.current) return setSaving('next');
    queue.current = undefined;
    setSaving(undefined);
    if (result) return setError(result);
    setDraft(undefined);
    setAdded([]);
  }
  useEffect(() => {
    const more = queue.current;
    if (saving !== 'next' || !more || library.revision === more.after) return;
    queue.current = undefined;
    // The server gave a new tag its own id.
    const own = new Map(more.tags.map((t) => [t.id, library.views.find((v) => normalized(v.label) === normalized(t.label))?.id]));
    const ids = more.chosen.map((id) => own.get(id) ?? id);
    const tags = more.tags.filter((t) => !own.get(t.id));
    setAdded(tags);
    setDraft({ base: library, chosen: ids });
    void apply(library, ids, tags);
  });
  return (
    <div data-edit-tags="">
      <button
        type="button"
        className={styles.option}
        data-tag-cancel=""
        aria-label={narrow ? undefined : `${item.name}, back to its menu`}
        onClick={back}
      >
        <ArrowBackIcon />
        <span className={styles.crop}>{narrow ? 'Back' : item.name}</span>
      </button>
      <div className={styles.query}>
        <Input
          ref={input}
          maxLength={64}
          data-find-tag=""
          aria-label="Find or create tag"
          placeholder="Find or create tag…"
          value={query}
          onValueChange={setQuery}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !composing(e)) {
              e.preventDefault();
              if (current) toggle(current.id);
              else create();
            }
          }}
        />
      </div>
      <div className={styles.list}>
        {term &&
          !current &&
          (invalid ? (
            <div className={styles.hint} aria-live="polite">
              {reserved(term) ? 'That name is used by the tag filter.' : 'Enter a visible tag name.'}
            </div>
          ) : (
            <button
              type="button"
              className={styles.option}
              data-create-tag=""
              onClick={create}
            >
              <AddIcon />
              <span className={styles.crop}>Create “{query.trim()}”</span>
            </button>
          ))}
        {matching.map((tag) => (
          <button
            key={tag.id}
            type="button"
            className={styles.option}
            data-check-tag={tag.id}
            aria-pressed={chosen.includes(tag.id)}
            onClick={() => toggle(tag.id)}
          >
            <span className={styles.tick}>{chosen.includes(tag.id) && <CheckIcon />}</span>
            <span className={styles.crop} title={tag.label}>
              {tag.label}
            </span>
          </button>
        ))}
        {!tags.length && !term && <div className={styles.hint}>Type a name to create your first tag.</div>}
      </div>
      {conflict ? (
        <div className={styles.hint} aria-live="polite">
          Tags changed elsewhere. Saved tags:{' '}
          {library.views
            .filter((t) => t.projects.includes(item.id))
            .map((t) => t.label)
            .join(', ') || 'none'}
          .
          <Button
            hierarchy="secondary"
            onClick={() => {
              const latest = library.views.filter((tag) => tag.projects.includes(item.id)).map((tag) => tag.id);
              const available = [...library.views, ...added].map((tag) => tag.id);
              setDraft({ base: library, chosen: rebaseSelection(selected, chosen, latest, available) });
              setError('');
            }}
          >
            Review merged choices
          </Button>
        </div>
      ) : duplicate ? (
        <div className={styles.hint} role="alert">
          That tag now exists. Go back and reopen Edit tags.
        </div>
      ) : (
        error && <div role="alert">{error}</div>
      )}
      {!connected && (
        <output className={styles.hint}>Reconnect to save tags.</output>
      )}
      {changed && !saving && (
        <div className={styles.save}>
          <Button data-tag-save="" pending={busy} disabled={!connected || conflict || duplicate || !!term} onClick={() => apply(base, chosen, added)}>
            Save
          </Button>
        </div>
      )}
    </div>
  );
}
export function Editor({ library, busy, save, close }: Props) {
  const [editing, setEdit] = useState(library.views.length ? '' : 'new');
  const [deleting, setDeleting] = useState('');
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState<Library | undefined>(library.views.length ? undefined : library);
  const base = snapshot ?? library;
  const conflict = base.revision !== library.revision;
  const latest = library.views.find((t) => t.id === (editing || deleting));
  const reset = () => {
    setEdit('');
    setDeleting('');
    setError('');
    setSnapshot(undefined);
  };
  const begin = () => {
    reset();
    setSnapshot(library);
  };
  async function commit(views: Library['views']) {
    if (conflict || busy) return;
    const message = await save({ revision: base.revision, views });
    if (message) setError(message);
    else reset();
  }
  return (
    <SheetFrame title="Manage tags" onClose={close}>
      <div className={styles.sheet} data-tag-library="">
        <div className={styles.hint}>
          {library.views.length
            ? 'Private to your account on this Pi. Renaming a tag updates it on all your devices.'
            : 'Create a private tag, then assign it from a project’s ⋯ menu.'}
        </div>
        <div className={styles.list}>
          {sorted(base.views).map((t) =>
            editing === t.id ? (
              <NameField
                key={t.id}
                initial={t}
                tags={library.views}
                busy={busy || conflict}
                confirm="Save"
                onCancel={reset}
                commit={(updated) => commit(library.views.map((tag) => (tag.id === t.id ? updated : tag)))}
              />
            ) : deleting === t.id ? (
              <div key={t.id} className={styles.confirm} role="alert">
                <strong>Delete “{t.label}” everywhere?</strong>
                <div className={styles.hint}>Only the tag is removed. Your projects stay.</div>
                <div className={styles.horizontal}>
                  <Button hierarchy="secondary" disabled={busy} onClick={reset}>
                    Cancel
                  </Button>
                  <Button
                    data-delete-confirm=""
                    semantic="negative"
                    disabled={conflict}
                    pending={busy}
                    onClick={() => commit(library.views.filter((v) => v.id !== t.id))}
                  >
                    Delete tag
                  </Button>
                </div>
              </div>
            ) : (
              <div key={t.id} className={styles.manageRow}>
                <span className={styles.rowTitle}>{t.label}</span>
                <IconButton
                  hierarchy="tertiary"
                  data-rename-tag={t.id}
                  title="Rename"
                  aria-label={`Rename ${t.label}`}
                  disabled={busy}
                  onClick={() => {
                    begin();
                    setEdit(t.id);
                  }}
                >
                  <EditIcon />
                </IconButton>
                <IconButton
                  hierarchy="tertiary"
                  data-delete-tag={t.id}
                  title="Delete"
                  aria-label={`Delete ${t.label}`}
                  disabled={busy}
                  onClick={() => {
                    begin();
                    setDeleting(t.id);
                  }}
                >
                  <DeleteIcon />
                </IconButton>
              </div>
            ),
          )}
          {editing === 'new' ? (
            <NameField
              tags={library.views}
              busy={busy || conflict}
              confirm="Create"
              onCancel={reset}
              commit={(newItem) => commit([...library.views, newItem])}
            />
          ) : (
            <Button
              hierarchy="tertiary"
              data-create-tag=""
              disabled={busy}
              iconStart={<AddIcon />}
              onClick={() => {
                begin();
                setEdit('new');
              }}
            >
              New tag
            </Button>
          )}
        </div>
        {conflict && !busy && (
          <div aria-live="polite">
            Tags changed in another tab.{' '}
            {latest
              ? `Current name: ${latest.label}.`
              : editing === 'new'
                ? 'Check the updated library before creating.'
                : 'This tag was deleted.'}
            {latest || editing === 'new' ? (
              <Button
                hierarchy="secondary"
                data-review-rename=""
                onClick={() => {
                  setSnapshot(library);
                  setError('');
                }}
              >
                Review latest and keep draft
              </Button>
            ) : (
              <Button hierarchy="secondary" onClick={reset}>
                Dismiss
              </Button>
            )}
          </div>
        )}
        {error && <div role="alert">{error}</div>}
      </div>
    </SheetFrame>
  );
}
