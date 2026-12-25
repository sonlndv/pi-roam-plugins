# Generative UI

GenUI turns parts of Pi’s replies into controls you can use inside the conversation. Select a bar to inspect its rows, move a slider to test a budget, or answer a question with a button. You can also play a video and open its cover beside the chat.

[← Son’s Pi Roam plugin library](../README.md)

[Install the library](../README.md#add-the-library-to-pi-roam) · [Changelog](CHANGELOG.md) · [Credits](#credits)

## Get started

1. Add the library using the link above. If it’s already installed, skip this step.
2. Open **This Pi → Plugins** and turn on **Generative UI** (`son.genui`). It starts off by default.
3. Open a chat and paste one of the prompts below. Pi chooses how to present the answer, so the exact layout can vary. Ask for **plain text** when you don’t want controls.

**Want to try it without a model?** Open **Session → + → GenUI gallery**. Choose **Connected answer** and change the number of lessons from 40 to 60. At $25 per lesson the estimate changes from $1,000 to $1,500, making the $1,200 pass cheaper. The gallery is a sandbox: it cannot send replies. **Restart** resets the example.

## Compare video views

Start with sample numbers. No files or analytics account needed.

> Which video got the most views? Show a GenUI interactive bar chart grouped by video with the daily rows underneath. Use these Friday, Saturday and Sunday views: Earthrise 320, 570, 910; Orion 170, 270, 460; Liftoff 90, 150, 260.

**Try it:** Select **Earthrise**. Its three daily counts add up to **1,800** views, compared with 900 for Orion and 500 for Liftoff. You can inspect the rows without asking another question.

## Test an ad budget

Continue the chat, or use this prompt on its own:

> Make an interactive GenUI slider for promoting Earthrise. Let me change the budget from $0 to $250 in $5 steps, starting at $50. Assume $10 per 1,000 impressions and a 2% click rate. Show estimated impressions, clicks and progress toward 20,000 impressions. This is a simulation only.

**Try it:** Drag the slider to **$200**. The estimates should change as you drag.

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

**Try it:** Press play, pause on a frame, then select the image to open Pi’s file viewer beside the conversation. Pi needs the actual files, not just a video title or a link.

## If something is missing

- **No interactive answer?** Check that Generative UI is on. Try the gallery to separate a display problem from the model’s choice of response. For a calculator, explicitly ask for a GenUI slider with live results.
- **No media preview?** Check that the file is in this conversation’s working folder or this session’s uploads, that you have permission to read it, and that your browser can decode it. External URLs and arbitrary local paths do not embed.
- **Can’t send from the gallery?** That’s intentional. Use a real chat to send answers.

## Reference

Once enabled, GenUI provides the agent with guidance, authoring and preview tools and a separate scoped approval tool. The gallery includes six native examples and 103 legacy examples. The sections below cover reply behavior, privacy, authoring and development.

## Answering in chat

- A Round groups independent questions. A valid untouched recommendation counts on **Submit**. **Decide later** and **Need more information** are explicit unresolved answers. Sensitive choices start blank. When the Round is complete and valid, the exact reply appears inline. Press **Submit** directly; opening the editor is optional. No conversational reply or review authorizes an action.
- Check the counts, jump to the first unanswered question and optionally use **Review reply** to inspect or edit the outgoing text. In standalone plan, research and analysis cards use **Edit & submit**. Reconcile manual edits if the structured answers change. **Submit** sends to the original conversation as the signed-in person, without writing to the composer.
- A busy agent receives a follow-up. The plugin reserves a private request before sending and records acceptance only after Pi acknowledges it. If delivery is uncertain, check the conversation and use **Retry** to reuse the same request ID. The queue label matches the personal follow-up by text for display only. Acceptance does not prove the agent has read it.
- **Revise** creates a new reply and leaves the original in the transcript. Changed structured choices identify dependent topics when the author supplied `affects`. The agent must supply confirmed history and decide which questions need revisiting; the plugin cannot reconstruct undeclared dependencies or infer decisions from free text.

## Inline images and video

Call `son__genui__media` with the full path returned for a generated or uploaded file in this session’s uploads, its `kind` (`image` or `video`), and a useful `label`. Copy the returned `genui-media` fence into the finished reply where the preview belongs. An optional `caption` is displayed in chat. PNG, JPEG, WebP, GIF, AVIF, BMP, MP4, M4V, WebM, MOV and Ogg video are supported subject to browser decoding. A reply can show four previews.

Images open in the standard file viewer when pressed. Videos have playback controls and do not autoplay. Previews ask for file access as the current reader. Markdown and other ordinary file links still open in the File pane. No external URL, generic local path, HTML or SVG embedding.

For an existing image or video the person explicitly asks to see in the conversation’s working folder, call `son__genui__project_media`. It returns a reference restricted to that conversation, working folder and machine. GenUI plays the original through Pi Files instead of copying or uploading it. Paths outside the working folder, symlinks and hidden paths are not admitted. If the browser cannot decode the file, use **Open in file viewer**.

## Approving a new action

An ordinary choice, including a choice about already authorized work, needs one submission. If the action needs new permission, Pi instead uses its native request system. **Approve & proceed** approves one specified invocation; the action, scope, consequences, tool and exact arguments are shown first. Nothing is selected in advance. **Reject**, **Decide later** and **Discuss only** all stop that invocation without running it. The request expires after ten minutes. It is not a reusable permission or evidence the action finished.

Use an existing native gate when there is one, including `badlogic.approvals` for bash. Do not ask again in GenUI. If no native gate applies, the agent can call `son__genui__approve_action` directly for one concrete namespaced tool with stable, explicit, non-secret arguments. It parks until an Admin answers through Pi's authenticated request UI, then runs the tool through its normal validation and gates. The approval UI and conversation reply pipeline are separate.

## Authoring and review

Lead with the conclusion, strongest evidence and caveats that might change it. Add a visual only if it explains a relationship; for example, use a native `mermaid` fence for a process or a calculator for changing consequences. Label illustrations and show the rule when an input is unknown. Don't invent personal inputs, follow-up decisions or controls in agent-to-agent messages.

In code mode, inspect `api("son__genui")`. Return the tool result to yourself, then copy its **entire** `genui` fence verbatim once after the prose. Tools validate typed data (up to 32,000 characters of generated JSON per result), not the truth of the evidence. They neither send nor run actions. If unavailable or invalid, keep the answer readable in prose.

| Tool | When to use it |
| --- | --- |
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

An `answer` requires questions and sections. Use distinct, stable IDs, not layout instructions or matching titles. Show shared evidence once and question-specific context next to the options. When a finished answer has several verified native blocks, **Combined reply** groups their editors at the last native block. Each keeps its own fields, even for repeated question IDs. One preview and Submit cover the whole answer. Unused review sections stay out; edit the plan or choose **Include plan review** to contribute it. Adding a reviewed legacy offer does not require a question about an idle analysis or finding.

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
- **Ask Pi** sends a question only after Submit. Including view settings or up to ten records adds those exact values to the private draft and preview. A selected row includes all its fields. Raw file contents otherwise stay in the mounted editor. Reopening a card requires reselecting a local file.
- Pi stores native drafts, receipts and view settings in a Chord table scoped to the authenticated person. A second sign-in can resume synced drafts. Unsynced changes are page-local and can be lost on reload; wait for saving to finish. On concurrent edits, copy the local draft before reloading. No browser storage is used. Never include secrets in answers, views or drafts.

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
- Legacy experiments can reset on remount. An added contribution survives in the native draft once synced. In the gallery, offers are copy-only.
- The supported subset uses inline data. There is no access to workspace files, Git, agents, audio or external services (including map tiles and image search). No `app` HTML execution, `render_ui` tool, automatic legacy repair or Paseo commands. Use Pi's HTML widgets for custom apps.

## Appearance

Chat cards and the session gallery follow Pi's current semantic colors, UI and code font stacks, and text size. A light, dark, system or text size change updates mounted cards in place. Gallery controls and the draft actions use Elanor components. The sandbox uses the upstream renderer with a Pi theme adapter, not a copy of the host DOM. The sandbox resolves light and dark colors in the host page and updates on palette and font changes without remounting the card. Niphra fonts from `@earendil-works/elanor-fonts` and [Geist and Geist Mono 1.10.0](https://www.npmjs.com/package/geist/v/1.10.0) are bundled with their SIL Open Font Licenses so the sandbox does not fetch fonts. The separate HTML widget preview follows system appearance, not Pi's private theme setting.

## Build and verification

From `genui/` with Node 26.15.1+ and Chromium:

```sh
npm ci --ignore-scripts
npm run check
npm test
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium npm run test:browser
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/project-media-browser.mjs
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/approval-browser.mjs
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/usr/bin/chromium node tests/media-browser.mjs
```

The browser commands test the gallery, conversation replies and approvals in temporary Pis with a scripted provider and isolated storage. It never targets an existing session. The npm SDK is 1.11; the local target also supports 1.10. `npm test` includes the upstream suites and native behavior tests.

`npm run build` generates the frame, exact CSP hashes, example catalog, standalone `dist/preview.html` and legacy-only `dist/widget.html`. The three runtime TypeScript files in `dist/` are included for installation. Rebuild after editing the sources. Installing changed dependencies and applying the plugin are separate operator steps; reload after applying to pick up new CSP hashes. A local source points directly at the working folder, so do not assume editing it isolates changes from a running Pi.

For Markdown prose inside legacy `ui` fences, use `Text("**Bold**")`. Old `Markdown(...)` calls render through the same restricted text component. `Progress` defaults to a 0–100 scale; pass `max:1` for fraction inputs.

Pi's `AnswerFoot` slot preserves the built-in controls and places cards beside matched Markdown snippets. In answers with more than six interactive blocks, legacy views open on demand while verified native decisions stay available. Streaming, unmatched, ambiguous and malformed blocks retain their source. A second plugin replacing this slot may conflict. Pele diagrams use ordinary `mermaid` fences. Native delivery requires an exact conversation match, an unambiguous composer and Pi's send capability.

The opaque `allow-scripts` legacy frame gets only the compiled renderer and stylesheet approved by hash. It can report size and offer text, not submit native replies, read drafts or access source capabilities. Links, clipboard and adding a legacy offer require a separate action outside the frame.

## Credits

The build bundles the DSL, component renderers and offline examples from [anh-chu/paseo-plugin-genui 0.4.1](https://github.com/anh-chu/paseo-plugin-genui/tree/65bf5f6), originally from [ComicBit/bb-plugin-genui](https://github.com/ComicBit/bb-plugin-genui), under Apache-2.0 (see `LICENSE`). Roam facets, sandbox bridge and offline host adapters replace the Paseo host. No Paseo daemon or Excalifont assets are bundled.
