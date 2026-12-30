# Developing Pi Roam Annotation

From this folder, with Node 26.15.1 or newer and Chromium installed, run:

```sh
npm ci --ignore-scripts
npm run check
npm test
```

The browser suite runs a disposable Pi server and a synthetic model. It checks citation delivery, draft isolation, access across users, sharing boundaries, touch controls, deletion and restart. Set `CITE_SHOTS` to an existing folder to capture screenshots. Phone emulation does not verify native text selection on a physical phone.

## Integration limits

- The composer and mentions use Pi’s APIs. Selection and the split view also rely on transcript markup. Retest on Pi upgrades. Citation anchors check the exact text at its saved offsets, not the nearest match.
- Each side request refreshes up to 100 messages and 64,000 characters of main context from the sender’s inputs and completed answers. It excludes tool results, reasoning, expanded attachments and other people’s inputs. Redaction of the snapshot is best effort. It does not cover an explicit selection or question. The side model has no tools.
- Saved history belongs to one person in one parent conversation in the session worker store. It lasts until deleted or the session store is removed. Unsent side drafts and partial replies aren’t saved. Interrupted sends may leave unanswered questions.
- `read_side_chat` checks the latest 1,000 entries of the calling conversation for a matching committed mention and uses its author as the owner. Reattach older links to renew access. Reads are paged at 12,000 UTF-16 units. Large histories haven’t been load-tested.

The worker, RPC, inference, client, redaction, snapshot and column lookup adapt [Side Chat](https://github.com/QuangThai/pi-roam-side-chat/tree/4907cba746d65c05e8ea31a2058827a896c0423f) by Nguyen Quang Thai. Its [MIT notice](LICENSE-QuangThai) is included. No Pi core patch is required.
