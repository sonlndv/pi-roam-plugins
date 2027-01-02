import {
  MachineConnections,
  machineAnswer,
  machineAvailable,
  reachMachine,
} from '@earendil-works/pi-roam/v1/server/environments';
import { sampleWithAccess, probe } from './device-sample.ts';
import { DeviceUsage } from './contract.ts';
import { defineFacet, withAbortSignal } from '@earendil-works/pi-roam/v1';
import {
  callerOfPrincipal,
  admitOwner,
  Things,
  callerKey,
  OwnerAccess,
} from '@earendil-works/pi-roam/v1/server';

export const serveDevice: Parameters<typeof defineFacet>[0] = (host) => {
  // Allow independent readers but never an unbounded burst of probes.
  const pending = new Set<string>();
  host.serve(
    DeviceUsage,
    ({ workspace }, principal, _admission, self) => {
      const caller = callerOfPrincipal(principal);
      const access = self.get(OwnerAccess, { callerKey: callerKey(principal) });
      const things = self.get(Things, {});
      const keep = self.registry(MachineConnections);
      return {
        sample: async ({ machine }, call) => {
          if (principal.kind !== 'person' || pending.size >= 4) return null;
          const key = principal.person + ':' + machine;
          if (pending.has(key)) return null;
          pending.add(key);
          const timeout = AbortSignal.timeout(8500);
          const signal = call.abortSignal ? AbortSignal.any([call.abortSignal, timeout]) : timeout;
          const ctx = withAbortSignal(signal, call);
          try {
            return await sampleWithAccess(
              async () => {
                signal.throwIfAborted();
                const answer = await machineAnswer(things, workspace, machine, caller, ctx);
                return access.owner.value && !signal.aborted && machineAvailable(caller, answer);
              },
              async () => {
                const host = await reachMachine(things, keep.value, workspace, machine, ctx);
                return host && (() => probe(host, ctx));
              },
            );
          } catch {
            // No shell output, paths or transport details go back to the page.
            return null;
          } finally {
            pending.delete(key);
          }
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
};
