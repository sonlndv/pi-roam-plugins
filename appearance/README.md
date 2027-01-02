# ThemUI

ThemUI makes Pi Roam easier to see and use. Put projects above chats, filter them by tag, group conversations into sections and pick from six color palettes.

## Try it

1. As the Pi owner, [add or update the plugin library](https://github.com/sonlndv/pi-roam-plugins/blob/main/README.md#add-the-library-to-pi-roam). Review the server code before installing. If you already have `son.appearance` from another source, do not add a duplicate.
2. Choose **ThemUI** (`son.appearance`). Use only one sidebar plugin at a time. If you use Sidebar Projects, keep its installation and disable it before enabling ThemUI. Its tags and other private data do not transfer.
3. Open a project’s **⋯ → Edit tags**, add a tag, then use the sliders next to **Projects** to filter by that tag. To group chats, choose **New section** from the sliders beside **Recent chats**.
4. Open **Themes and text** in Preferences to try colors and fonts. Use **Apply** to keep your changes.

The plugin is off by default. Tested on Pi Roam 1.12.0. This is an independent plugin, not an official Earendil distribution. [Release notes](CHANGELOG.md).

### Motion and response

On a phone, the sidebar’s **…** menu reserves space for the five common chat actions while Pi checks what you can do. The title appears immediately. Slow connections still show Pi’s loading message. Larger menus can grow and scroll, including at larger text sizes. The menu never borrows actions from a different chat.

The rail, Settings and composer give feedback on press without moving the controls. **Reduce Motion** in your device’s accessibility settings removes the added animations. A press is not confirmation that a change has saved or a message was sent.

### Home and Settings

Home opens a resume sheet over the workspace, independently of the shared Start app. Continue the current session or the most recently active named session you can access. Other recent sessions and sessions needing attention are listed from Pi’s live role-filtered workspace data. Apps opens Pi Home explicitly. **Search Pi → Home and recent chats** opens the same list without replacing Pi’s **Home** command. The Pi Roam title opens Home from the first expanded row. In the compact rail use the Pi mark. New chat still uses Pi’s native action and More menu. The compact sidebar retains the collapse, expand, Inbox and Settings actions. Pi 1.11 puts extension headers after New, so an isolated mount inside its actions container puts Home first in both visual and keyboard order. A text suffix is only contributed to the English label when this root can create sessions. If those host landmarks change, review `navigation/home.tsx` before upgrading.

Open the **Settings** gear in the sidebar or phone drawer for Pi’s native Global Settings. **Home → Global Settings** reaches the same page. For your personal settings over the current chat, use the account menu and open **Preferences**. **Themes and text** opens the editor over the current page. For the ThemUI directory and its existing scoped shortcuts, choose **Search settings** in the command menu. On desktop the directory opens **General** beside the topic list. On a phone, pick a topic and use Back to return to the list. **Browse by location** groups accessible settings by person, chat, project, Global and administration. The available topics and locations depend on your access.

**General** shows Pi’s Language and Detail level and registered personal preference rows. **Appearance** holds Pi’s Theme choice and the ThemUI catalog. **Keyboard shortcuts** and contributed sections open in Settings. Search by title, category, alias or location, not by saved value. Use **/** to search. Enter opens a single unambiguous action. Back from an editor restores the opener; Escape first goes back or clears the search. Close leaves Settings. Each Pi editor keeps its own save behavior; for example, Instructions can save while you type or when you leave.

**Models** separates the current chat from defaults for new chats. Search “model for this chat” to change the open main conversation with Pi’s model picker. When Pi confirms the model and thinking level, **Return to chat** takes you back to your draft. A project row opens its one available local defaults record, or its settings if there isn’t exactly one. New projects copy the nearest defaults record when they’re created. Later edits don’t change existing chats.

**Account** is personal. **People** separates access to this project from Pi-wide groups and invitations. **System → Start app** affects everyone on the Pi and appears only with permission. Pi and each plugin still own their editors, access checks and saves.

### Colors

Continuity uses the original pure-black Ink colors for Dark and the Continuity colors for Light. Choose Dark, Light or System under **Appearance** in Pi’s native Preferences. Mode is Pi’s native personal preference and saves immediately. The sun or moon inside the ThemUI sample previews the other mode without saving it.

Open **Preferences → Appearance → Themes and text** on desktop or phone. Owners can also open **Things → Themes and text** in Global Settings. The entry marked **Only you** changes personal settings, not the workspace. The command **Change themes and text…** opens the same editor. When the native Preferences entry can be verified, closing the editor returns to the row. Otherwise Pi closes it over the page underneath.

Continuity, Bloom, Moss, Tide, Ember and Iris each supply one light and one dark palette. Choosing a pair doesn't change light or dark. Try a pair on the workspace or use **Apply** to save. Discard drops the pair and text edits, not a change of light or dark. Undo is available after you apply. Search finds the catalog by theme, accent and font names, including “chat size”, “interface font” and “code size”. System, Light and Dark are Pi’s native Theme preference. Down and Up move through results and back to search; typing in search never changes a setting.

The rail keeps existing chat and project actions. Between Projects, personal sections, Recent chats and Archive it now centers a single 1 px line in each 24 px gap at normal scale. This spacing and matching hover geometry apply to both modes. No larger list rows.

Tags apply only to workspaces. Older chat assignments are retained in storage but not offered, counted or returned. Tag names and assignments are private to the same person on the same Pi. The filter is local. An untouched editor follows new assignments; an active draft is protected when another device saves. This does not merge legacy Sidebar storage.

### Starting point

With no saved customization, Pi controls the type, size roles and document serif. No setting is written on load. A saved numeric chat size of 14 remains 14. Older custom profiles with no size choices retain their previous 14 px starting point. Reset the sizes and fonts to return to native typography.

Choose **Home → Global Settings** to open Pi’s native inventory. Pi-wide People, Groups and Links still open in Pi’s Global settings. Profile, Sign-ins and device pairing use their specific native account pages. Installed Plugins and Policy still open in Pi’s administration app.

**Search settings → Tools → AI & tools guide** explains the difference between the picker below a chat and Session defaults in a place. It provides location guidance only. It does not inspect providers or credentials, pick a workspace, change permissions or replace Global settings.

Compare six miniature Pi Roam windows under **Themes**. Tab to the selected pair and use the arrow keys to change the draft. On narrow screens, choose **Preview workspace** and **Show sidebar**. The miniatures keep the original theme colors. The workspace sample includes your accent. **Auto** removes only the override. **Show saved** compares against your current settings without applying the draft.

In **Try in workspace**, choose **Chat**, **Interface** or **Code** beside the size, then adjust with − or +. The three sizes and palette are a single draft. **Show saved** freezes the controls for comparison. Apply saves the combination for your account. To scale only this device, use Pi’s **Bigger text**, **Smaller text** or **Actual text size** commands instead. Those take effect immediately, outside Apply and Undo.

Filing opens in a bottom sheet on phones and a compact menu beside its trigger on desktop. Pi still owns the initial chat actions.

### Sidebar actions

On desktop, choose **⋯ → Rename** on a project. The name is selected in the sidebar, so you can type immediately. Press Enter or click away to save. Escape cancels. A blank name keeps the old one. On a phone, edit the name in the project sheet.

**⋯** on a project, chat or section opens a Pi row sheet on phones and an anchored menu on desktop. The project sheet supports **More**, **Back**, inline rename and **Edit tags**; a tick saves a tag at once. What cannot be saved, without a connection or after a change on another device, stays with a Save button. Swipe down or press Escape to dismiss. Pi controls browser Back for the whole overlay stack. The sliders beside Projects open one menu that sorts projects and filters them by tag, like the sliders beside Recent chats.

### Organizing chats

- Select **Recent chats** to open the same no-project draft as **New chat**. Send the first message to create the chat. The arrow folds the list. If you cannot start a chat at the root, the heading only folds the list. New chat centers the message field vertically in the full window when space allows. The panel scrolls on short screens.
- **Recent chats → sliders** is present even before you make a section. The flat list initially follows Pi's recent order. Create an empty section here, or open a chat's **⋯ → New section** to file that chat immediately.
- **File in section…** changes your private grouping, not Pi membership. A chat can be in one section. New sections appear before existing sections, then unfiled chats. Creating a section reveals it without reordering its siblings. Open a section's **⋯** to rename, move or remove it. Removal keeps the chats and never restores or archives anything.
- Drag a chat by its row with a mouse. With a finger, hold the row or its **⋯** for a moment, then move. The row moves with the mouse or the finger and the others make room. Drop it in a personal section to file it or in **Recent chats** to unfile it. A section that is folded, empty or sorted by itself lights up as a whole. Sorting and filters stay on, so a read chat won’t show under **Unread**. Drag a personal section heading onto another to move the whole section, or use **Move up** and **Move down** in its menu.
- A short line marks an exact position. Drop on a heading to append in manual order. For keyboard controls, open the chat menu with Shift+F10 or **⋯**, navigate with arrows and confirm with Enter. Use **Move up**, **Move down** or **File in section… → Choose position → destination → Before a chat / At end**.
- Personal sections appear above **Recent chats**, which lists only unfiled root chats. Folding one list leaves the others open. Use a section’s **⋯** or the **Recent chats** sliders to sort by name, recent activity or manual order and filter to unread chats. Choices stay on this device after a reload or rename. **Reset chat view** resets only that list. To position a chat manually, use manual order and clear filters in both lists.
- **Archive**, restore, Pin, Rename and the native actions under **More** still belong to Pi. A pin or archive can hide a row without losing its place. Only permitted root chats currently shown by Pi can appear in sections. No project chat is copied or reparented. A subtle vertical guide marks project children.
- Section names and ordering are private to the signed-in person on this Pi's one main root. The store keeps opaque keys, not chat titles or content. Keys are matched locally against Pi's admitted rows, never resolved as access credentials. Stale keys can remain for later restore. Section folds are local to this browser and root. Sign in over HTTPS or localhost for Web Crypto. Limits: 256 sections, 64 characters per name, 12,000 retained placements. A concurrent save is rejected, not merged. Reopen the menu and review the current order before retrying.

### Project navigation and Device usage

Use **Filter by** under the sliders beside **Projects** to match any selected private tag or choose Untagged. Counts include each matching project once, never chats. A parent or descendant shown for context does not add to the count. Filtering leaves Recent chats alone. A hidden project still hides its own subtree. Pins stay visible. Only file chats with a visible destination. Existing placements on hidden chats can be removed from their section menu. **Sort by** is in the same menu, which Shift+F10 on the Projects heading also opens. Sorting changes top-level projects, not Recent chats. Choose **Manual order**, clear any filter, then open **Arrange projects…** to move eligible siblings. With at least two pinned projects, **Arrange pins…** is also available during automatic sorting. Project pins and manual order are browser-local. The sort mode is temporary. Inbox opens Pi's own list. Owners can open **Device usage** through **Search settings**. This Pi comes first. Machine visibility and sampling depend on the owner's access; there is no history or periodic sampling.

### Upgrade boundary

The plugin keeps Appearance's preference keys. It deliberately does not read another plugin's private tables or browser storage. Pi Roam 1.11 `docs/data.md` (names, lines 47–51) specifies that a changed plugin identity denotes new data. If Sidebar is accidentally enabled, ThemUI yields navigation to it. This safety guard is not a migration. Turning Sidebar off exposes an independent project catalog. Reverting to the old owner shows its old catalog, not later edits in ThemUI. A supported, reviewed handoff and rollback of private tags, assignments, project order, pins and folds across browsers is required before personal rollout.

### Workspace

Open **Preferences → Appearance → Themes and text**, or search Pi for **Change themes and text…**. Pi’s own **Theme** command selects System, Light or Dark. When ThemUI is enabled, the desktop title bar shows a small profile icon instead of your name. It opens the same account settings; the phone header and Pi switcher are unchanged.

The workspace and preview share one foundation. Automatic accent follows the theme and mode.

Shared actions use subtly rounded rectangles. ThemUI also styles supported Pi buttons, tabs and inputs in plugin sheets and panels. On phones those controls keep room for a fingertip. Compact toolbars, custom HTML and embedded pages can keep their own sizes and shapes.

**Interface font** controls navigation, menus and controls. **Reading font** controls chat and the composer. Choose **Native** to keep Pi’s reading defaults or **Follow interface** to link them. Previously linked profiles stay linked. **Calibri (if installed)** uses the local face or falls back to the native sans family. No Microsoft font ships with ThemUI.

**Code font** offers Niphra Mono, Geist Mono and System mono. **Syntax highlighting → High contrast** changes supported fenced code in chat, not the highlighter, terminals, diffs or embedded editors. Forced colors take priority.

Switching themes keeps fonts, sizes, syntax and explicit accents. **Accent** offers Automatic, Teal, Cobalt, Plum and OLED Red. For red on black, choose Continuity and OLED Red with Pi in Dark mode.

### Inkline workspace

The current chat uses a heavier label and a soft grey inset. The selected tab has a fine underline. Changing your accent changes actions and focus, not which rows look selected. A lone desktop Chat tab needs no underline. A project chat’s highlight starts under its project name. Sibling chat titles share the same indent. Pins and loose chats keep their own positions. An outline follows keyboard focus independently. The desktop Chat band shows the accessible project and chat names when Chat has its own group. Pi owns pane placement, the composer, draft storage, resizing and drag order.

For a temporary file in a wide pane, choose **Keep** in the tab bar to prevent replacement on the next preview. In narrow panes or on a phone, use **Tab actions → Keep tab open**. The shortcut uses the same Pi action and returns focus to the tab. Closing a preview never invokes a publish or save command.

### Conversation and composer

The laptop in the composer shows **Omarchy** for this Pi’s local machine or the connected machine’s name for a remote session. Hover or tap to see the folder. This changes only the footer label. Pi’s location picker still controls where tools run.

Your own messages sit at the end of the line, on the right in English. Pi’s replies start at the reading edge. Pi still owns author names, timestamps and message actions. Pending messages, uploads and other participants keep their own sender or status treatment. **Copy**, **Quote**, **Show more** and **Scroll to the end** are Pi controls. Use **Copy** beside a code block to copy just that snippet. Long lines scroll independently of the button. File references still open through the native file pane.

A filled accent arrow means Send is available. A muted arrow is disabled; a square stops a running turn. During work, the current step uses the accent. Expand the activity summary to inspect individual steps, including failure details. A failed step is not a request for approval.

### Artifacts and approvals

Open a file reference to inspect it. **Rendered** and **Source** are native viewers. Source keeps Pi’s code styling, scrolling and line numbers. On a narrow split, file information moves above the viewer controls. Opening a file never keeps the next preview or submits the draft automatically.

**Inbox** shows requests you can access. Select a request to see the session and details. For an elevation, read the beneficiary, scope, end time and Pi’s warning before deciding. **Review…** opens details; it does not grant permission. Pi and the requesting plugin determine which actions are available. Closing a sheet is not a decision. ThemUI never answers, approves, retries or declines a request for you.

### Float tabs

The tab strip keeps Pi’s native drag, keyboard and close controls. In a split, the underline follows the focused group. The tab list marks the entire selected row, separate from keyboard focus. The desktop chat path shows the current context.

- The numbered **Tab actions** button opens the list. Desktop counts views in that pane group; the phone’s single list includes Chat. A lone permanent Chat needs no list.
- **Preview** marks a temporary session tab. **Keep tab open** prevents the next preview from replacing it. This is not a pin. **Close all** closes only closable tabs, never Chat.
- ThemUI supplies the `PaneTabMenu` component while enabled. Pi still owns the tab order, history and preview state. Do not enable two plugins that replace that component together. The desktop reveal helper uses the native tab strip’s layout landmarks; retest on host upgrades.

### Reading sizes

Adjust **Chat size** from the editor or the live trial. **Typography** also includes Interface and Code. Use the left and right buttons to decrease or increase a value. Each number is the base size, before browser text zoom. Try in workspace first or choose Apply to save.

One set of sizes applies in either mode. Steps are one CSS pixel at normal zoom. The editor shows the base size; the workspace still honors native zoom, headings, smaller metadata and larger phone input targets.

| Control | Default | Range | Applies to |
| --- | ---: | ---: | --- |
| Chat | 16 | 12–20 | Messages, replies, inline code and composer text |
| Interface | 14 | 12–17 | Navigation, tabs, tool labels and other interface roles |
| Code | 14 | 11–18 | Standalone code blocks, tool output and diffs |

**Reset typography** restores all three fonts and sizes without changing the accent, theme or syntax. Reset beside a group restores its font and size. Resetting Code also restores Follow theme.

### Preview, save and recover

- The sample is fictional. The arrow shows the draft Send color. It cannot send a message. The check marks the selected theme. A separate outline shows keyboard focus. The reply follows Chat size and the code block uses the draft code font and size. **Try in workspace** shows your unsaved draft on this page only. If the sample mode differs, the button names the workspace mode it will use. Use **Previous theme** and **Next theme** to cycle through all six pairs without leaving the workspace. Text sizes, fonts and a custom accent stay in place. Use **Show current** and **Show preview** to compare. While showing Current, the theme arrows, size controls and Apply are unavailable. **Back to sample**, Escape and browser Back leave Try without losing edits.
- Use **Discard** in the editor or during a trial. Back asks before discarding edits. **Apply** sends one complete selection to your account on this Pi. Leaving after Apply does not cancel a write already sent.
- A refusal keeps the draft for retry. If you left with browser Back before the refusal, use **Review draft** on the same page. A change from another browser asks you to compare before replacing it. **Keep draft** acknowledges the conflict; it does not save.
- **Undo** restores the exact previous selection. It is offered on the originating page for 30 seconds (paused while focused, pending or showing a failure) and expires on a newer observed selection. Closing or reloading the page loses local recovery. Roam doesn't offer a conditional preference write: simultaneous saves can still race.

### Compatibility and rollback

ThemUI is off by default. Its signed-in page styling targets Pi Roam 1.11.0 and 1.12.0. The current automated checks run on 1.12.0 only. The active session has a soft inset; a failed Standard activity has a leading warning even if Roam shortens the count. Open Steps for the full error. ThemUI never changes transcript detail, native Theme, browser metadata, root zoom or terminal settings. It does not inject styles into embedded documents.

Saved palette IDs (`default`, `signature`, `harbor`, `paper`, `obsidian`) display with the same Continuity foundation, retaining separate fonts, accents and sizes. No automatic migration. Editing typography or accent preserves an existing active selection’s stored palette ID. Before downgrading to 0.7.1, apply Continuity in 0.8.x on each account using a new theme. Version 0.7.1 falls back to defaults for the full selection when given an unknown palette. If already downgraded, don't apply any edits: restore 0.8.x first, then choose Continuity. Reload older tabs before saving a new theme.

A cold page starts with stock Roam until preferences arrive. The three legacy preferences are read without migration writes until the first Apply. Unloading removes page styling, not saved values. For 0.12.0, roll back to **0.11.12**, not 0.11.11. Older readers can treat an unfamiliar value as an empty selection. Reload older tabs before saving.

Fonts are served locally: [Geist 1.10.0](https://www.npmjs.com/package/geist/v/1.10.0) ([OFL](fonts/OFL.txt)) and upright variable [Noto Sans 5.3.1](https://www.npmjs.com/package/@fontsource-variable/noto-sans/v/5.3.1) ([OFL](fonts/noto-sans/OFL.txt)). Geist interface and prose fall back through Noto Sans to the native stack. Code falls back to native monospace.

## License

ThemUI is licensed under [Apache 2.0](https://github.com/sonlndv/pi-roam-plugins/blob/main/LICENSE). The bundled fonts retain their [Geist](fonts/OFL.txt) and [Noto Sans](fonts/noto-sans/OFL.txt) licenses. See the [Elanor icon notice](ELANOR-ICON-NOTICE.md) for icon credits.
