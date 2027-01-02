import { BACKGROUND_CONTEXT, PI_WORKSPACE, withAbortSignal, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { ThisDevice, type MachineId } from '@earendil-works/pi-roam/v1/environments';
import {
  CloseIcon,
  Popover,
  RefreshIcon,
  useHeld,
  useMe,
  usePopup,
  ComputerIcon,
  useThings,
  useWorkspace,
  ValueRow,
} from '@earendil-works/pi-roam/v1/web';
import { useMachines } from '@earendil-works/pi-roam/v1/web/environments';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { DeviceUsage, type Reading } from './contract.ts';
import { deviceLabels, noComputer } from './device-labels.ts';
import styles from './device.module.css';

const INFO = ['info'] as const;
const title = 'Device usage';

/** The owner's row in Pi's Settings, with Plugins and Policy. Nothing is read until it is opened. */
export function DeviceRow() {
  const me = useMe();
  const owner = me?.kind === 'person' && me.owner;
  const pi = useWorkspace(owner ? PI_WORKSPACE : undefined, INFO);
  const popup = usePopup();
  const anchor = useRef<HTMLSpanElement>(null);
  // Refresh disables itself while the first reading arrives. Focusing it
  // would drop focus outside the popover and let Escape close Settings.
  const cancel = useRef<HTMLButtonElement>(null);
  const button = () => anchor.current?.closest('button') ?? null;
  if (!owner || pi.kind !== 'ready') return null;
  const workspace = pi.held.data.info.workspace;
  return (
    <>
      <ValueRow
        Icon={ComputerIcon}
        label={<span ref={anchor}>{title}</span>}
        data={{ 'data-device-button': '' }}
        onChoose={() => popup.onOpenChange(true)}
      />
      <Popover.Root popup={popup}>
        <Popover.Portal>
          <Popover.Positioner className={styles.positioner} anchor={button} side="top" align="center" sideOffset={6}>
            <Popover.Popup initialFocus={cancel} finalFocus={button} aria-label={title} className={styles.popup} data-device-panel="">
              {popup.open && <Detail workspace={workspace} cancel={cancel} close={() => popup.onOpenChange(false)} />}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </>
  );
}

const EMPTY = [] as const;
function Detail({ workspace, cancel, close }: { workspace: WorkspaceId; cancel: RefObject<HTMLButtonElement | null>; close: () => void }) {
  const list = useMachines(workspace);
  const device = useThings(workspace, { kind: ThisDevice });
  const [selected, select] = useState<MachineId>();
  const [revision, refresh] = useState(0);
  const [reading, busy] = useState(false);
  const ready = list.kind === 'ready' && device.kind === 'ready';
  const rows = ready
    ? deviceLabels(
        list.rows.filter((row) => row.access === 'use'),
        device.rows[0]?.thing,
      )
    : [];
  // Do not connect to a remote on open or when another device goes away.
  const target = selected ?? (device.kind === 'ready' ? device.rows[0]?.thing : undefined);
  const current = rows.find((row) => row.machine === target);
  const machine = current?.machine;
  return (
    <div className={styles.panel}>
      <header>
        <strong>{title}</strong>
        <button
          type="button"
          aria-label="Refresh readings"
          disabled={!machine || reading}
          onClick={(event) => {
            if (document.activeElement === event.currentTarget) cancel.current?.focus({ preventScroll: true });
            refresh((r) => r + 1);
          }}
        >
          <RefreshIcon />
        </button>
        <button ref={cancel} type="button" aria-label="Close device usage" onClick={close}>
          <CloseIcon />
        </button>
      </header>
      {rows.length > 0 && (
        <div className={styles.tabs} role="group" aria-label="Computers">
          {rows.map((row) => (
            <button
              key={row.machine}
              type="button"
              title={row.label}
              aria-pressed={row.machine === machine}
              onClick={() => select(row.machine)}
            >
              {row.tab}
            </button>
          ))}
        </div>
      )}
      {current ? (
        <Sample
          key={current.machine + ':' + revision}
          machine={current.machine}
          name={current.label !== current.tab ? current.label : undefined}
          workspace={workspace}
          busy={busy}
        />
      ) : (
        <p role="status">{noComputer(list.kind, device.kind)}</p>
      )}
    </div>
  );
}

function Sample({
  workspace,
  machine,
  name,
  busy,
}: {
  busy: (active: boolean) => void;
  workspace: WorkspaceId;
  machine: MachineId;
  name?: string;
}) {
  const hold = useHeld(DeviceUsage, { workspace }, EMPTY);
  const client = hold.kind === 'ready' ? hold.held.plain : undefined;
  const [result, setResult] = useState<{ data: Reading; time: string } | null>();
  useEffect(() => {
    if (!client) return;
    busy(true);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      busy(false);
      setResult(null);
    }, 10000);
    const signal = controller.signal;
    void client
      .sample({ machine }, withAbortSignal(signal, BACKGROUND_CONTEXT))
      .then(
        (data) => {
          if (!signal.aborted) setResult(data && { data, time: new Date().toLocaleTimeString() });
        },
        () => {
          if (!signal.aborted) setResult(null);
        },
      )
      .finally(() => {
        clearTimeout(timer);
        if (!signal.aborted) busy(false);
      });
    return () => {
      clearTimeout(timer);
      controller.abort();
      busy(false);
    };
  }, [client, machine, busy]);
  const failed = hold.kind === 'failed' || hold.kind === 'unavailable' || result === null;
  const data = client && result?.data;
  const online = data && [data.cpu, data.memory, data.disk].some((n) => n !== null);
  return (
    <section className={styles.sample}>
      {name && <strong>{name}</strong>}
      {data && online ? (
        <div className={styles.readings}>
          <ReadingRow title="CPU" value={data.cpu} total={100} />
          <ReadingRow title="Memory" value={data.used} total={data.memory} />
          <ReadingRow title="Disk free" value={data.free} total={data.disk} />
        </div>
      ) : (
        <p className={styles.readings}>{failed || data ? 'No readings available. Try refreshing.' : 'Reading device usage…'}</p>
      )}
      <div className={styles.identity}>
        <span role="status" data-online={!!online}>
          {online ? 'Online' : failed || data ? 'Unavailable' : 'Checking…'}
        </span>
        {data && online && <span>Updated {result.time}</span>}
      </div>
    </section>
  );
}

const gib = (n: number) => (n / 2 ** 30).toLocaleString(undefined, { maximumFractionDigits: 1 });
function ReadingRow({ title, value, total }: { title: string; value: number | null; total: number | null }) {
  const text =
    value === null || !total
      ? 'Unavailable'
      : title === 'CPU'
        ? value + '%'
        : gib(value) + ' / ' + gib(total) + ' GiB';
  return (
    <div className={styles.metric}>
      <span>{title}</span>
      <span>{text}</span>
    </div>
  );
}
