import { PI_WORKSPACE, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { useWorkspace } from '@earendil-works/pi-roam/v1/web';
import { useRoute } from '@earendil-works/pi-roam/v1/web/kit';

const info = ['info'] as const;
export function usePlace(workspace?: WorkspaceId) {
  const hold = useWorkspace(workspace, info);
  if (hold.kind !== 'ready') return;
  const place = hold.held.data.info;
  return place.present && (workspace === PI_WORKSPACE || place.workspace === workspace) ? place : undefined;
}

// Never show the last workspace's title while the route is changing or access is lost.
export function useWorkspaceContext() {
  const route = useRoute();
  const active = usePlace(route.kind === 'target' ? route.target.workspace : undefined);
  const chat = active?.kind === SessionWorkspace.name ? active : undefined;
  const parent = usePlace(chat?.parent ?? undefined);
  const candidate = chat ? parent : active;
  const project = candidate?.kind === Project.name ? candidate : undefined;
  return { chat, project };
}
