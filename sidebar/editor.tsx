import { Button, IconButton, Input } from '@earendil-works/elanor-react';
import {
  AddIcon,
  CloseIcon,
  DeleteIcon,
  EditIcon,
  SheetFrame,
  CheckIcon,
  ArrowBackIcon,
} from '@earendil-works/pi-roam/v1/web';
import { useRef, useState } from 'react';
import type { Item } from './library.ts';
import { normalized, reserved } from './names.ts';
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
  const issue = reserved(value)
    ? 'That name is used by the project filter.'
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
  close,
  back,
}: Props & { item: Item; back: () => void }) {
  const [base, setBase] = useState(library);
  const [chosen, setChosen] = useState(() =>
    base.views.filter((t) => t.projects.includes(item.id)).map((t) => t.id),
  );
  const [added, setAdded] = useState<Tag[]>([]);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const tags = sorted([...base.views, ...added]);
  const term = normalized(query);
  const current = tags.find((t) => normalized(t.label) === term);
  const matching = tags.filter((t) => normalized(t.label).includes(term));
  const conflict = base.revision !== library.revision;
  const duplicate = added.some(
    (a) => chosen.includes(a.id) && base.views.some((t) => normalized(t.label) === normalized(a.label)),
  );
  function create() {
    if (!term || current || reserved(term) || busy) return;
    const t = newTag(query);
    setAdded([...added, t]);
    setChosen([...chosen, t.id]);
    setQuery('');
    input.current?.focus();
  }
  function toggle(id: string) {
    setChosen(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
    setQuery('');
  }
  async function apply() {
    if (conflict || busy || duplicate || term) return;
    const next = [...base.views, ...added]
      .filter((t) => !added.includes(t) || chosen.includes(t.id))
      .map((t) => {
        const yes = chosen.includes(t.id);
        if (yes === t.projects.includes(item.id)) return t;
        return { ...t, projects: yes ? [...t.projects, item.id] : t.projects.filter((p) => p !== item.id) };
      });
    const result = await save({ revision: base.revision, views: next });
    if (result) setError(result);
    else close();
  }
  return (
    <div data-edit-tags="">
      <button
        type="button"
        className={styles.option}
        data-tag-cancel=""
        aria-label="Back to project actions"
        disabled={busy}
        onClick={back}
      >
        <ArrowBackIcon />
        <span className={styles.crop}>{item.name}</span>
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
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && !busy) {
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
          (reserved(term) ? (
            <div className={styles.hint} aria-live="polite">
              That name is used by the project filter.
            </div>
          ) : (
            <button
              type="button"
              className={styles.option}
              data-create-tag=""
              onClick={create}
              disabled={busy}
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
            disabled={busy}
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
      {conflict && !busy ? (
        <div className={styles.hint} aria-live="polite">
          Tags changed in another tab. Latest tags:{' '}
          {library.views
            .filter((t) => t.projects.includes(item.id))
            .map((t) => t.label)
            .join(', ') || 'none'}
          .
          <Button
            hierarchy="secondary"
            onClick={() => {
              setBase(library);
              setError('');
            }}
          >
            Review and keep choices
          </Button>
        </div>
      ) : duplicate ? (
        <div className={styles.hint} role="alert">
          That tag now exists. Go back and reopen Edit tags.
        </div>
      ) : (
        error && <div role="alert">{error}</div>
      )}
      <div className={styles.save}>
        <Button data-tag-save="" pending={busy} disabled={conflict || duplicate || !!term} onClick={apply}>
          Save
        </Button>
      </div>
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
    <SheetFrame title="Manage Tag" onClose={close}>
      <div className={styles.sheet} data-tag-library="">
        <div className={styles.hint}>
          {library.views.length
            ? 'Private to you. Renaming a tag updates it everywhere you use it.'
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
                <div className={styles.hint}>Only the tag is removed. Your projects and chats stay.</div>
                <div className={styles.horizontal}>
                  <Button hierarchy="secondary" onClick={reset}>
                    Cancel
                  </Button>
                  <Button
                    data-delete-confirm=""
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
              iconStart={<AddIcon />}
              onClick={() => {
                begin();
                setEdit('new');
              }}
            >
              Create tag…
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
        <div className={styles.footer}>
          <Button hierarchy="secondary" data-tag-done="" onClick={close}>
            Done
          </Button>
        </div>
      </div>
    </SheetFrame>
  );
}
