import { MachineId } from '@earendil-works/pi-roam/v1/environments';
import { method, num, nul, union, type Static, obj, Server, WorkspaceId } from '@earendil-works/pi-roam/v1';
import { appearance } from '../plugin.ts';

const value = union([num(), nul()]);
const reading = obj({ cpu: value, used: value, memory: value, disk: value, free: value });
export type Reading = Static<typeof reading>;
export const DeviceUsage = appearance.remote('device-usage', {
  version: 1,
  hostAddress: () => Server(),
  admission: obj({}),
  params: { workspace: WorkspaceId },
  state: {},
  methods: { sample: method(obj({ machine: MachineId }), union([reading, nul()])) },
});
