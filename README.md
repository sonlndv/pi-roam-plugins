# Son’s Pi Roam plugin library

This is my home for the plugins I build and use in [Pi Roam](https://pi.dev), the workspace from Earendil. I’m starting with **GenUI**. I’ll add more plugins here as they’re ready.

## Browse the library

Each plugin has its own folder. Open its guide to see what it does, how to turn it on, and examples you can try in a chat.

| Plugin | What it adds | Try it |
| --- | --- | --- |
| [GenUI](genui/) | Interactive answers in chat: charts, sliders, decisions, video and photos. | [Compare video views](genui/README.md#compare-video-views) · [Test an ad budget](genui/README.md#test-an-ad-budget) · [Preview media](genui/README.md#preview-a-video-and-its-cover) |

## Add the library to Pi Roam

**One repository, one source.** Add the URL below once. You can turn individual plugins on or off without installing each folder separately.

1. As the Pi owner, open **This Pi → Plugins → Add plugin**.
2. Paste the repository URL and select **Look up**.

   ```text
   https://github.com/sonlndv/pi-roam-plugins
   ```

3. Review the source before selecting **Install**. Server plugins can access your Pi’s data, so only install code you trust.
4. Turn on the plugin you want. For the first release, look for **Generative UI** (`son.genui`).

No ZIP, local build, or separate download is needed. If you already use a plugin with the same ID from another source, check that installation before adding a second copy.

<details>
<summary>Prefer the command line?</summary>

With Pi Roam running, add the collection:

```sh
pi-roam plugin install git:github.com/sonlndv/pi-roam-plugins@main
```

Then enable GenUI:

```sh
pi-roam plugin on son.genui
```

</details>

## Updates

**GenUI 0.1.0** adds inline previews for existing project images and videos. Ask for a specific file in the chat’s working folder to see the original without attaching it again. [Changelog](genui/CHANGELOG.md).

Review updates in **This Pi → Plugins**. Updates apply to the collection as a whole. Each plugin’s guide links to its own release notes and credits.

This is my independent collection, not an official Earendil distribution.
