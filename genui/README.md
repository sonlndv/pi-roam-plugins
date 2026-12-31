# Generative UI

GenUI turns parts of Pi’s replies into controls you can use inside the conversation. Select a bar to inspect its rows, move a slider to test a budget, or answer a question with a button. You can also play a video and open its cover beside the chat.

[← Son’s Pi Roam plugin library](../README.md)

[Install the library](../README.md#add-the-library-to-pi-roam) · [Changelog](CHANGELOG.md) · [Credits](#credits)

## Get started

1. Add the library using the link above. If it’s already installed, skip this step.
2. Open **This Pi → Plugins** and turn on **Generative UI** (`son.genui`). It starts off by default.
3. Open a chat and paste one of the prompts below. Pi chooses how to present the answer, so the exact layout can vary. Ask for **plain text** when you don’t want controls.

**Want to try it without a model?** Open **Session → + → GenUI gallery**. Choose **Connected answer** and change the number of lessons from 40 to 60. At $25 per lesson the estimate changes from $1,000 to $1,500, making the $1,200 pass cheaper. The gallery is a sandbox: it cannot send replies. Search by task or component name. **Native reply** examples show how a reply works in chat. **Local visual** examples let you explore data. **Compatibility** examples demonstrate older controls. Replies stay in the preview. You can review an offer before using **Copy** or **Open link**. Those controls really do copy text or open a new tab.

**Edit source** shows the JSON or `ui` for the current example. **Run** applies your edits. **Restart** resets the preview to what you last ran, without applying a newer draft. Each example keeps its edits until you close the gallery. Choose **Restore original** and confirm **Discard edits** to undo changes to just that example.

Some examples use original illustrations bundled with the gallery. They are not screenshots, proof or links to your files. **Acceptance evidence** and **Provenance deploy** show a separate `Compare` below the summary. Running edited source or pasting the same code into chat does not load gallery artwork. Restore the original example to see the illustrations again.

## Compare video views

Start with sample numbers. No files or analytics account needed.

> Which video got the most views? Show a GenUI interactive bar chart grouped by video with the daily rows underneath. Use these Friday, Saturday and Sunday views: Earthrise 320, 570, 910; Orion 170, 270, 460; Liftoff 90, 150, 260.

**Try it:** Select **Earthrise**. Its three daily counts add up to **1,800** views, compared with 900 for Orion and 500 for Liftoff. You can inspect the rows without asking another question.

## Test an ad budget

Continue the chat, or use this prompt on its own:

> Make an interactive GenUI slider for promoting Earthrise. Let me change the budget from $0 to $250 in $5 steps, starting at $50. Assume $10 per 1,000 impressions and a 2% click rate. Show estimated impressions, clicks and progress toward 20,000 impressions. This is a simulation only.

**Try it:** Drag the slider to **$200**. The estimates change as you drag. For an exact step, use the minus and plus buttons or focus the slider and press an arrow key. Home and End take you to the limits. Moving vertically over the slider scrolls the conversation without changing the budget.

| Budget | Estimated impressions | Estimated clicks | Progress |
| ---: | ---: | ---: | ---: |
| $50 | 5,000 | 100 | 25% |
| $125 | 12,500 | 250 | 62.5% |
| $200 | 20,000 | 400 | 100% |

These numbers use the assumptions in the prompt. Moving the slider doesn’t buy ads or send a message to Pi.

## Answer a question

> Give me a quick GenUI choice: should we preview the video or the cover photo first?

**Try it:** A button labelled **Send Video** sends that choice immediately. Use **Add note** if you want to explain your choice first. On a standard decision card, selecting an option only updates the draft. Review it and press **Send reply** to submit.

For several decisions at once, try this instead:

> Help me plan a tutorial. Ask me about audience, length and tone in a single GenUI Round.

Choose an answer for each question and submit them together. A reply is not permission to publish or spend money.

## Preview a video and its cover

Use a short video and a cover photo that are already in this conversation’s working folder, or attach them to **this same chat**. Then name the exact files you want to see:

> Show `exports/demo.mp4` inline with `exports/cover.png` beneath it. Use the originals; don’t export or upload a copy.

**Try it:** On the inline prompt, allow pictures and videos for a duration, or **Show this answer once**. Select an image to expand it in chat. Images open in Pi’s picture preview. Pinch, double-tap or double-click to zoom. Drag to pan. On a keyboard, use **+** or **−** to zoom and **0** to fit. **Open in file viewer** opens Pi Files. Close the preview with **×** or Escape. Pi needs the actual files, not just a title or link.

The duration is **for you across this Pi**, including other projects and Global. It changes what GenUI displays, not which files you or an agent can access. Choose **Block inline media** to stay off, or use **Take back inline display** in **Media access** or **Your settings → Your preferences → Inline pictures and videos**. One-answer display lasts only for the current view. It never approves a private file. Expiry returns to Ask; withdrawal stays off until you change it.

Withdrawal hides previews and stops playback on updated pages. It does not recall loaded content, cancel previously issued links or revoke Pi Files access. Already-open older pages may need a reload. Links for uploads, project files and agent-selected originals can last a day, even after display ends. Private link limits are below.

## Browse images together

> Show the two screenshots in this project side by side.

A wide chat compares two pictures side by side. On a phone, swipe through the pictures or switch to Grid. Open a picture to zoom or step through the group. Closing the preview returns you to the last picture you viewed.

## Mark a video frame

1. Pause a video and choose **Mark frame**. The toolbar appears for session uploads and working-folder previews when the main draft accepts attachments. Outside originals and private picks are view-only.
2. With **Note** selected, tap the detail, type a comment and choose **Done**. Drag the label to move it without moving its target. Tap the label to edit it. Use **Text** for an unconnected label. Two fingers zoom or pan and cancel an unfinished stroke.
3. Choose **Select and pan** to drag a mark, tap its stroke to change its size or color, or delete it. Drag empty space to pan. The toolbar follows your Pi theme. Ink colors stay the same when the theme changes.
4. Choose **Attach copy**. This **uploads a PNG to session storage immediately**, even if you never send the message. People with access to the session’s uploads may see it. A video still includes its time in seconds in the filename. The original stays unchanged.
5. Add your instructions to the existing draft and press **Send**. If the upload succeeded but insertion failed, **Add to draft** retries insertion without uploading again.

Keyboard shortcuts: V selects and pans, N creates a note, A draws an arrow, B draws a box, P draws with the pen and T places text. Use Ctrl or Command with Z to undo. Add Shift to redo.

Until you attach, marks exist only in the open preview. Closing asks before discarding marks. Reloading, leaving the conversation or losing access can clear them. GenUI checks the original’s path, size, modification time and access before attaching. If the source changed, reload the preview. Markup supports up to 16 million pixels and 8,192 pixels on either edge. The PNG must fit the 25 MB limit.

## Preview a file outside the working folder

**Let the agent choose.** For example:

> Pick a random photo and a short video from my sample media folder. Show both here.

With inline display on, you don’t have to pick each file. The agent uses files it can already access. Each reader needs their own Pi Files access to see the original. Use this for files suitable for the conversation. The answer uses a reference, but tool history can include the original path.

**Choose privately.** If you don’t want to share a path with the agent or other readers, ask to pick the file yourself:

> Show a video from outside this working folder. Let me choose the original in Pi Files.

1. If inline display is waiting for your choice, expand **Private preview options…** and choose **Show this answer once**. This does not turn on previews elsewhere. Then expand **Choose your own file…** and select **Choose a file…** to pick the video. Check the resolved **File** at the top of the review sheet. Only you see your selection. Other readers pick their own files.
2. Choose **Allow once** for just this file, or set **Access** to **This session**. Under **Where**, keep **This file** or select **Choose a folder…**. If you pick a folder, check the **Folder** shown below the file. Folder access covers later images and videos you explicitly pick in that folder or its visible subfolders.
3. For session access, check **Ends** before you choose **Allow for this session**. The default is **In 1 hour**. The other options are **When I take it back**, **In 15 minutes**, **In 4 hours**, **In a day**, and **In a week**. **Cancel** abandons the draft. **Deny** closes this request for you alone.

To stop session previews, open **Media access** in the session’s side panel. Under **Your media access in this session**, check the machine, file or folder, and deadline. Select **Take back access** for the scope you want to stop.

## If something is missing

- **No interactive answer?** Check that Generative UI is on. Try the gallery to separate a display problem from the model’s choice of response. For a calculator, explicitly ask for a GenUI slider with live results.
- **No media preview?** Check Pi Files access and browser support for the format. For outside files, the agent needs access to the original to choose it. You can also ask to choose privately. You cannot use the request to gain access to a file Pi Files cannot already read. External URLs and arbitrary local paths do not embed.
- **Can’t send from the gallery?** That’s intentional. Use a real chat to send answers.

## Reference

Once enabled, GenUI provides the agent with guidance, authoring and preview tools and a separate scoped approval tool. The gallery includes six native examples and 103 legacy examples. The sections below cover reply behavior, privacy, authoring and development.

## Answering in chat

- A Round groups independent questions. A valid untouched recommendation counts on **Send reply**. **Decide later** and **Need more information** are explicit unresolved answers. Sensitive choices start blank. Sensitive choices show the valid reply inline. Press **Send reply** directly; opening the editor is optional. No conversational reply or review authorizes an action.
- Check the counts, jump to the first unanswered question and optionally use **Review reply** to inspect or edit the outgoing text. In standalone plan, research and analysis cards use **Edit reply**. Reconcile manual edits if the structured answers change. **Send reply** sends to the original conversation as the signed-in person, without writing to the composer.
- A busy agent receives a follow-up. The plugin reserves a private request before sending and records acceptance only after Pi acknowledges it. If delivery is uncertain, check the conversation and use **Retry** to reuse the same request ID. The queue label matches the personal follow-up by text for display only. Acceptance does not prove the agent has read it.
- **Revise** creates a new reply and leaves the original in the transcript. Changed structured choices identify dependent topics when the author supplied `affects`. The agent must supply confirmed history and decide which questions need revisiting; the plugin cannot reconstruct undeclared dependencies or infer decisions from free text.

## Inline images and video

Call `son__genui__media` with the full path returned for a generated or uploaded file in this session’s uploads, its `kind` (`image` or `video`), and a useful `label`. Copy the returned `genui-media` fence into the finished reply where the preview belongs. An optional `caption` is displayed in chat. PNG, JPEG, WebP, GIF, AVIF, BMP, MP4, M4V, WebM, MOV and Ogg video are supported subject to browser decoding. A reply can show four previews. Place related image fences together at the top level. Two adjacent images appear side by side in a wide chat. Prose between them keeps them separate. Videos and private picks stay independent. Narrow pairs and groups of three or four start in Carousel. Swipe the picture or use the navigation buttons and arrow keys. Grid shows the whole set. A wide pair offers Compare instead. These layouts also apply to earlier answers.

Open a picture to browse the group in Pi’s native viewer. Swipe at fitted size, use the arrow keys, or select Previous or Next. Each picture needs its own access check. Close to return to the selected picture. Still images are view-only. You can still mark a paused video frame.

The upload tool checks that the path names a direct child of this session’s uploads. It does not read the file or verify that it exists. Narrow chats show compact previews. Select an image to expand it in chat. **Open in file viewer** opens the original in Pi Files. Videos have playback controls and do not autoplay. You can open the file viewer even while a video loads. Previews ask for file access as the current reader. Markdown and other ordinary file links still open in the File pane. No external URL, generic local path, HTML or SVG embedding.

For an existing image or video the person explicitly asks to see in the conversation’s working folder, call `son__genui__project_media`. It returns a reference restricted to that conversation, working folder and machine. GenUI plays the original through Pi Files instead of copying or uploading it. Paths outside the working folder, symlinks and hidden paths are not admitted. A sibling directory in the same repository is still outside the conversation’s working folder.

For an outside image or video, call `son__genui__original_media` with its exact full `path`, `kind`, public `label` and optional public `caption`. If the person asks you to choose, use your existing authorized tools to pick an eligible original, at random if requested. Do not put a location in the label or caption. Return the `genui-media` fence unchanged. The reference is bound to the original conversation, machine and working folder. It tracks a path, not a frozen copy. GenUI checks the original again on resolution and rejects hidden files, links and uploads. This does not grant access or use a reader’s private picks.

For uploads, project files and agent-selected originals, use **Open in file viewer** if the browser cannot display the file. GenUI rechecks the reference and Pi Files access before opening it. If the original is no longer reachable, the viewer action disappears. After restoring access or correcting the file, press **Retry preview**. Never make a scratch copy to work around these boundaries.

### Private media requests

Only when someone wants to choose their own outside image or video, call `son__genui__request_media` with `kind`, a public `label`, and an optional public `caption`. Copy the returned `genui-media` fence. It identifies the request, not a file or an approval. Do not use this as a substitute for known originals you cannot show. Do not include paths, slashes, URLs, or private details. GenUI never opens a private selection in the shared File pane. It grants no rights to the agent or to other readers.

The request belongs to the originating session, conversation, machine, and media kind. Pi checks each reader’s current file access. A picker can resolve a link before returning a selection. Review the displayed destination. GenUI rejects unresolved links, hidden paths, nonregular files, and folders at or above home or at a filesystem root. A five-minute review expires without approval. The server checks the file’s location, size, and modification time again at approval.

- **Allow once** authorizes one attempt to issue a private preview. Scrolling past the card does not use it. If the response is lost after the server commits the decision, a reload or second tab cannot issue another link. Ask for a new request.
- **Allow for this session** applies to that reader, session, machine, and resolved path. It covers eligible replacements at the same path, not a frozen copy. A later request still needs an explicit file pick. A covered pick needs no new approval. Closing a tab, reloading, restarting Pi, or archiving and reopening the same session does not cancel a valid grant. **When I take it back** never extends to another session.
- **Permanent removal:** Removing a person from Pi clears their inline-display setting and private media decisions and grants across sessions. Other readers keep theirs. Removing a session clears its media requests and all readers’ decisions and grants for that session. Pi does not replay cleanup that GenUI missed while it was off.
- **Expiry and revocation** stop new GenUI previews under that grant. They cannot recall delivered bytes or invalidate an already issued Pi Files link. An image link allows one request within 60 seconds. A video link can serve repeated range requests for up to one hour so seeking works, even after a shorter GenUI grant ends. These links address paths, not immutable file versions. Keep them private.

## Approving a new action

An ordinary choice, including a choice about already authorized work, needs one submission. If the action needs new permission, Pi instead uses its native request system. **Approve & proceed** approves one specified invocation; the action, scope, consequences, tool and exact arguments are shown first. Nothing is selected in advance. **Reject**, **Decide later** and **Discuss only** all stop that invocation without running it. The request expires after ten minutes. It is not a reusable permission or evidence the action finished.

Use an existing native gate when there is one, including `badlogic.approvals` for bash. Do not ask again in GenUI. If no native gate applies, the agent can call `son__genui__approve_action` directly for one concrete namespaced tool with stable, explicit, non-secret arguments. It parks until an Admin answers through Pi's authenticated request UI, then runs the tool through its normal validation and gates. The approval UI and conversation reply pipeline are separate.

## Authoring and review

Lead with the conclusion, strongest evidence and caveats that might change it. Add a visual only if it explains a relationship; for example, use a native `mermaid` fence for a process or a calculator for changing consequences. Label illustrations and show the rule when an input is unknown. Don't invent personal inputs, follow-up decisions or controls in agent-to-agent messages.

In code mode, inspect `api("son__genui")`. Return the tool result to yourself, then copy its **entire** `genui` fence verbatim once after the prose. Tools validate typed data (up to 32,000 characters of generated JSON per result), not the truth of the evidence. They neither send nor run actions. If unavailable or invalid, keep the answer readable in prose.

| Tool | When to use it |
| --- | --- |
| `son__genui__catalog` | Find up to eight matching example titles, keys, intents, formats and capabilities. Search by task, component name or exact key. It returns metadata, not sample source or live data. |
| `son__genui__decision` | One choice, including yes/no, or a Round. Use stable question IDs, distinct labels, exact recommendations with reasons, `sensitive:true` for deliberate, unpreselected choices and `history` for confirmed decisions. Defer dependent questions. Mark in-scope implementation choices `intent:"implementation"` and continue once they are submitted. A reply cannot expand permission or waive required approvals. |
| `son__genui__answer` | A choice or Round with linked evidence, estimates or item reviews. Use **one** such block for one shared native draft and reply. |
| `son__genui__plan` | Include/exclude, edit and comment by stable step ID. `dependsOn` checks indirect conflicts. Supply `previous` and `unresolved` for revision comparison. |
| `son__genui__research` | Explain direct support, inference, disagreement or unknowns. Cite sources with dates where known. Challenge, verify, investigate or compare specific findings. |
| `son__genui__analysis` | Link bars, totals, exact rows, two-dimensional pivots, filters, sorting and arithmetic. Expand without creating a second copy. |

**Quick choice is opt-in.** Only mark a harmless, reversible standalone question `lowRisk:true`. Omit it for uncertain stakes. Use two or three short options, no extra context, dependencies, option details or history. Existing work and mixed cards use draft review. The renderer checks structure, not real-world risk.

~~~
```genui
{"kind":"decision","title":"Monthly report","questions":[{"id":"Q1","prompt":"Use the monthly report?","lowRisk":true,"options":[{"label":"Yes"},{"label":"No"}],"recommended":"Yes","reason":"It covers all four weeks."}]}
```
~~~

### Connecting evidence to questions

An `answer` requires questions and sections. Use distinct, stable IDs, not layout instructions or matching titles. Show shared evidence once and question-specific context next to the options. When a finished answer has several verified native blocks, **Combined reply** groups their editors at the last native block. Each keeps its own fields, even for repeated question IDs. One preview and **Send reply** cover the whole answer. Unused review sections stay out; edit the plan or choose **Include plan review** to contribute it. Adding a reviewed legacy offer does not require a question about an idle analysis or finding.

If the signed-in person already has an independent draft, pending request or receipt for these blocks, the older editors stay separate and labelled. The plugin does not migrate, combine or resend those records. Retry uses the original reserved text even if a chart is no longer available.

- An illustrative `estimate` multiplies whole units (`quantity:null` for unknown) by a whole-dollar `rate`. A `comparison` links by `estimate` ID and supplies a fixed alternative. A `lowerCost` rule links a question ID and comparison ID to exact option labels (`estimateOption`, `fixedOption`), instead of static advice. Ties and missing inputs don't recommend. No arbitrary formulas in these rules.
- When listed in the tool schema, a read-only `matrix` section for a multi-option choice compares labelled `columns` with `rows` of `criterion` and aligned `values` (`null` denotes unknown). Mark decisive rows `decisive:true` and surface a reversal-critical `caveat`. For information alone prefer an ordinary Markdown table.
- Optional `charts` link illustrative points to question IDs via `supports`. Set `table:true` for an exact fallback. A failed chart without equivalent evidence or unknown supporting data removes dependent defaults, not deliberate answers.
- Include an estimate, a specific `analysis` value (`itemColumn` and `valueColumn`), a `plan` step comment or a `research` finding challenge. These are targeted contributions, not the full standalone editors. Inclusion freezes the reviewed context. Remove it or resolve competing versions with **Replace**, **Keep both** or **Cancel**. Browsing, sorting and filtering don't add data to the reply.

For a likely missed choice or malformed standalone card the worker can request one formatting-only continuation with tools blocked. Detection is conservative, not guaranteed; mixed fences, busy inboxes and ambiguous prompts may remain prose. The original answer can appear before the correction. No repair can choose an answer for the person.

## Data and privacy

**In an answer, every inline row is visible to the conversation.** Use only authorized, shareable values. `sourceKind: "illustration"` labels examples. For a result already obtained through an authorized Pi tool, project only the relevant columns and set `sourceKind: "query"`, `source` and `asOf`. The same object can be opened privately as a `.json` result export:

```json
{"kind":"analysis","title":"Sample costs","sourceKind":"query","source":"Example monthly totals","asOf":"2026-01-01","columns":["School","Cost","Status"],"rows":[["Lake",20,"Open"],["Hill",30,"Closed"]]}
```

- **Pivot, filter & calculate → Aggregate → Money sum (exact)** sums one currency in integer cents across the total, groups and pivot. Use a raw column of plain signed decimals (no symbols, thousands separators or nonzero sub-cent digits). Missing cells stay missing; invalid amounts withhold affected totals rather than silently rounding them. Supply large amounts as decimal strings in JSON (up to 40 whole digits); unverified numeric inputs at or above 2^46 in magnitude are refused. CSV numbers verified against the original digits still work in ordinary calculations and exact sums. Uploaded JSON decimals that lose digits on conversion are kept as text. CSV follows the same rule except for nonzero measurements below 0.000001 in magnitude, which stay numeric and are invalid as whole cents. For query uploads in browsers without JSON source-token support, use decimal strings. Use decimal text at source whenever exactness matters: digits lost before import cannot be recovered. Bar lengths are approximate; labels are exact. Clear any formula before choosing Money sum. Switching to Sum or Average uses ordinary numbers instead.
- **Open snapshot** accepts a user-selected UTF-8 CSV with headers or a query export up to 1 MiB. Limits: 40 columns, 5,000 rows, 50,000 cells, 40 distinct pivot columns. These are snapshots, not source permissions.
- **Monitor file** uses the browser's read-only file picker where supported. It rechecks access every 30 seconds while mounted. An external producer must refresh an export. No database connector, stored file handle, credential, background service or arbitrary query execution. `purpose: "monitoring"` offers monitoring rather than assuming permission. During an Ask Pi draft the reviewed values stay fixed. For a decision in another card choose **Pause for review** first. Compare updates before adoption. Permission loss stops refresh and leaves the last snapshot visible.
- **Private views** save settings, including filter text, not file contents. Review column replacements before reusing a view. Local commands include “Average cost by school across status”, “Group by school and exclude cancellations” and “Calculate [Cost] / 2”. This is a bounded command grammar with one-step Undo, not an unrestricted natural-language interpreter. Formulas allow arithmetic, parentheses and column references, not code.
- **Ask Pi** sends a question only after **Send reply**. Including view settings or up to ten records adds those exact values to the private draft and preview. A selected row includes all its fields. Raw file contents otherwise stay in the mounted editor. Reopening a card requires reselecting a local file.
- Pi stores native drafts, receipts and view settings in a Chord table scoped to the authenticated person. A second sign-in can resume synced drafts. Unsynced changes are page-local and can be lost on reload; wait for saving to finish. On concurrent edits, copy the local draft before reloading. No browser storage is used. Never include secrets in answers, views or drafts.

### Shared Live state (M0)

The experimental `son__genui__live_create`, `son__genui__live_state` and `son__genui__live_change` tools manage a deliberately shared collection in the current session. This release provides the state and permission foundation, not a production inline list, linked board, or custom HTML view. Include only data suitable for every authorized session reader; a collection is not a private draft, receipt, approval, or media permission. Names and labels are plain text, limited to 256 characters; a collection holds at most 100 items.

People need Read to inspect and Send to edit. The session's own worker needs Read to inspect and Configure to author. An opaque collection ID does not grant access. Add and set-done change one item at a time; set-done requires its current item revision. If an edit is not confirmed, inspect before trying it again. Live does not automatically resend edits or create chat messages. Archive hides collections until restored. Permanent session removal removes them while the plugin is active; Pi does not replay missed removal callbacks for disabled plugins.

## Legacy `ui` cards

Use the declarative sandbox for specialized visuals, not new reply actions. For example, each additional seat adds $12 in this illustration:

~~~
```ui
$seats = 10
Card("Example", [Slider($seats, 1, 50, label: "Seats"), Metric("Total", "$" + fmt(12 * $seats))])
```
~~~

Use a sentence before the block. Put each statement on its own line. Inputs bind to `$state`; derived names and expressions recompute locally. Named arguments come after positional arguments. A `Card` can contain `Row`, `Stack`, `Grid`, `Metric`, `Table`, `Chart`, `Diagram`, `Plan`, `Decision`, `Form`, `Choice`, `Toggle`, `Slider`, `Input`, `Button` and more. For the exact syntax, see the examples in the gallery.

- Existing `Send(text)` offers text; `Queue(text)`, comments and edits collect within the card. Inspect the offer, then **Add to reply** in Pi to include it in the matching private draft. A legacy-only answer can open its own native draft. If the destination is ambiguous or missing, copy the text instead. Dismissing does nothing. Neither the frame nor the bridge can send or overwrite the composer.
- Legacy experiments can reset on remount. An added contribution survives in the native draft once synced. Gallery replies cannot be sent, but the review lets you copy text or open a proposed link.
- The supported subset uses inline data. There is no access to workspace files, Git, agents, audio or external services (including map tiles and image search). No `app` HTML execution, `render_ui` tool, automatic legacy repair or Paseo commands. Use Pi's HTML widgets for custom apps.

## Appearance

Chat cards and the session gallery follow Pi's current semantic colors, UI and code font stacks, and text size. A light, dark, system or text size change updates mounted cards in place. Gallery controls and the draft actions use Elanor components. The sandbox uses the upstream renderer with a Pi theme adapter, not a copy of the host DOM. The sandbox resolves light and dark colors in the host page and updates on palette and font changes without remounting the card. Niphra fonts from `@earendil-works/elanor-fonts` and [Geist and Geist Mono 1.10.0](https://www.npmjs.com/package/geist/v/1.10.0) are bundled with their SIL Open Font Licenses so the sandbox does not fetch fonts. The separate HTML widget preview follows system appearance, not Pi's private theme setting.

## Compatibility and updates

GenUI 0.4.0 was tested on Pi Roam 1.11.0 and 1.12.0. Update the existing library source; you do not need to add a second copy. Reload open GenUI pages after the update. Old pages may reject new preview requests until reloaded; this does not revoke links Pi Files already issued.

If you go back to GenUI 0.2.0, it does not enforce the 0.3.0 display setting, including **Block inline media**. Live references do not render there. Downgrading is not a way to revoke access or erase stored state.

## Build and verification

From `genui/` in a fresh, isolated checkout with Node 26.15.1+ and Chromium, use a short, writable temporary directory outside hidden folders. Never install dependencies in a running plugin or a linked SDK tree.

```sh
npm ci --ignore-scripts
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium npm run verify
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/project-media-browser.mjs
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/approval-browser.mjs
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/media-browser.mjs
CHROMIUM_BIN=/usr/bin/chromium node tests/legacy-markdown-browser.mjs
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/live-state-browser.mjs
```

To test the upgrade from 0.2.0, build or unpack an exact copy of that public release in a separate directory and run the project-media browser suite again with `GENUI_PROJECT_MEDIA_HOT_BASELINE` set to its `genui/` directory. Run only against a disposable test server, not an installed plugin. The installed Pi 1.12 test SDK verifies an uninterrupted apply but does not report a base-file comparison.

`verify` builds once, then runs type and plugin checks, the unit and server tests, and the gallery, main Pi, private media permission, personal display and image gallery browser suites in order. Run the supplemental commands above separately. It stops on failure. The standalone `check`, `test` and `test:browser` commands still build first when run on their own.

During iteration, run only the relevant check. For a narrow unit rerun, use `npm run build` followed by `npm run test:built -- tests/<file>.test.mjs`. Reuse those build outputs only while that checkout's build inputs and dependencies are unchanged. Keep one browser run per machine at a time when RAM is tight; run full `verify` on the final candidate.

The browser checks run against temporary Pis with a scripted provider and isolated storage. They never target an existing session. The locked SDK is Pi Roam 1.11.0. The unit suite includes the upstream suites and native behavior tests.

`npm run build` generates the frame, exact CSP hashes, example catalog, standalone `dist/preview.html` and legacy-only `dist/widget.html`. The three runtime TypeScript files in `dist/` are included for installation. Rebuild after editing the sources. Installing changed dependencies and applying the plugin are separate operator steps; reload after applying to pick up new CSP hashes. A local source points directly at the working folder, so do not assume editing it isolates changes from a running Pi.

For Markdown prose inside legacy `ui` fences, use `Text("**Bold**")`. Old `Markdown(...)` calls render through the same restricted text component. `Progress` defaults to a 0–100 scale; pass `max:1` for fraction inputs.

Pi's `AnswerFoot` slot preserves the built-in controls and places cards beside matched Markdown snippets. In answers with more than six interactive blocks, legacy views open on demand while verified native decisions stay available. Streaming, unmatched, ambiguous and malformed blocks retain their source. A second plugin replacing this slot may conflict. Pele diagrams use ordinary `mermaid` fences. Native delivery requires an exact conversation match, an unambiguous composer and Pi's send capability.

The opaque `allow-scripts` legacy frame gets only the compiled renderer and stylesheet approved by hash. It can report size and offer text, not submit native replies, read drafts or access source capabilities. Links, clipboard and adding a legacy offer require a separate action outside the frame.

### Focused browser regression

For an isolated browser regression, build once, then run just the matching case:

```sh
npm run build
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/pi-browser.mjs --case long-answers
```

Choose `long-answers` for keyboard and touch disclosure, or `device-workflow` for device handoff. Both run the same assertions as the full suite in a fresh temporary Pi. Run the full browser command for final verification; the focused run is not a substitute.

## Credits

The build bundles the DSL, component renderers and offline examples from [anh-chu/paseo-plugin-genui 0.4.1](https://github.com/anh-chu/paseo-plugin-genui/tree/65bf5f6), originally from [ComicBit/bb-plugin-genui](https://github.com/ComicBit/bb-plugin-genui), under Apache-2.0 (see `LICENSE`). Roam facets, sandbox bridge and offline host adapters replace the Paseo host. No Paseo daemon or Excalifont assets are bundled.
