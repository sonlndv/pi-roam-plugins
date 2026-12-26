import { sidebarPlugin } from './plugin.ts';

export const messages = sidebarPlugin.messages({
  en: {
    inbox: 'Inbox',
    pinned: 'Pinned',
    unpinProject: 'Unpin',
    more: 'More',
    back: 'Back',
    projects: 'Projects',
    recent: 'Other chats',
    recentEmpty: 'No chats outside projects',
    pinProject: 'Pin',
    projectPinName: (name: string) => `Pin ${name}`,
    projectUnpinName: (name: string) => `Unpin ${name}`,
    reorderProjects: 'Reorder projects…',
    projectOrderTitle: 'Project order',
    moveUp: 'Move up',
    moveDown: 'Move down',
    projectUp: (name: string) => `Move ${name} up`,
    projectDown: (name: string) => `Move ${name} down`,
    resetProjectOrder: 'Restore alphabetical order',
    notSaved: 'Your changes are visible here but could not be saved on this device.',
  },
});
