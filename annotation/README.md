# Pi Roam Annotation

Select a few words in Pi’s answer. You can quote them in your next message or ask a question on the side without losing your draft.

## Try it

1. Wait for Pi to finish an answer. Select a sentence and choose **Cite**.
2. Type a note like “Give me an example” and press **Enter**. Click the note to find that exact sentence again. Use the pencil to edit it.
3. Select another sentence and choose **Ask in side chat**. Ask a question there. Your main draft stays put.
4. Choose **Add to chat** to put a link in your draft. Click it to reopen the discussion. Nothing is sent to the main chat until you send the draft.

**Enter** saves a note. **Send** in the note editor sends your **whole main draft**. Cancel drops just the edit. The **Side chats** button beside Send lets you find a chat even if you never added its link.

## What stays private?

- Each side question uses your session’s model and may cost money. It gets your question, any text you selected, recent side exchanges and recent main chat context. It does not see your unsent main draft. Don’t include secrets.
- Pi saves side chats on the server from the first question. Other users can’t browse your list. This isn’t encryption against server administrators. Close hides a chat. Use the trash button and confirm to delete it.
- When you **send a link**, the main agent can read the completed questions, quotes and answers up to the point you added it. Later replies stay private unless you add the link again. In a shared chat, others may see the link and what the agent reads. Removing a link doesn’t erase history. Deleting a chat breaks its links but can’t take back what was already shared.

## Setup for the Pi owner

[Add the plugin library](https://github.com/sonlndv/pi-roam-plugins#add-the-library-to-pi-roam), or update it if you already have it. In **This Pi → Plugins**, turn on **Pi Roam Annotation** (`son.annotations`). It starts off. Use only one source for this ID.

Tested on Pi Roam 1.12.0. Select up to 16,000 characters in one finished answer. The highlight needs a browser with CSS Custom Highlight support and the original passage still on screen.

[Release notes](CHANGELOG.md) · [Developer guide](DEVELOPMENT.md) · [Apache 2.0](LICENSE)

Includes code adapted from [Nguyen Quang Thai’s Side Chat](https://github.com/QuangThai/pi-roam-side-chat/tree/4907cba746d65c05e8ea31a2058827a896c0423f) under the [MIT license](LICENSE-QuangThai).
