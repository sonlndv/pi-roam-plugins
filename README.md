# Son’s Pi Roam plugin library

This is my home for the plugins I build and use in [Pi Roam](https://pi.dev), the workspace from Earendil. Use **Sidebar Projects** to organize Coding, **GenUI** to make answers interactive and **Pi Roam Annotation** to quote a reply or ask a side question.

## Browse the library

Each plugin has its own folder. Open its guide to see what it does, how to turn it on, and how to try it.

| Plugin | What it adds | Try it |
| --- | --- | --- |
| [Sidebar Projects](sidebar/) | Pin, tag, filter and sort projects in the Coding sidebar. | [Tag your first project](sidebar/README.md#try-it) |
| [GenUI](genui/) | Interactive answers in chat: charts, sliders, decisions, video and photos. | [Compare video views](genui/README.md#compare-video-views) · [Test an ad budget](genui/README.md#test-an-ad-budget) · [Preview media](genui/README.md#preview-a-video-and-its-cover) |
| [Pi Roam Annotation](annotation/) | Quote a passage or ask a side question without losing your draft. | [Cite your first sentence](annotation/README.md#try-it) |

## Add the library to Pi Roam

**One repository, one source.** Add the URL below once. You can turn individual plugins on or off without installing each folder separately.

1. As the Pi owner, open **This Pi → Plugins → Add plugin**.
2. Paste the repository URL and select **Look up**.

   ```text
   https://github.com/sonlndv/pi-roam-plugins
   ```

3. Review the source before selecting **Install**. Server plugins can access your Pi’s data, so only install code you trust.
4. Turn on the plugin you want. Look for **Sidebar Projects** (`son.sidebar`), **Generative UI** (`son.genui`) and **Pi Roam Annotation** (`son.annotations`).

No ZIP, local build, or separate download is needed. If you already use a plugin with the same ID from another source, check that installation before adding a second copy.

<details>
<summary>Prefer the command line?</summary>

With Pi Roam running, add the collection:

```sh
pi-roam plugin install git:github.com/sonlndv/pi-roam-plugins@main
```

Then enable the plugin you want:

```sh
pi-roam plugin on son.sidebar  # Sidebar Projects
# pi-roam plugin on son.genui # Generative UI
# pi-roam plugin on son.annotations # Pi Roam Annotation
```

</details>

## Updates

**Pi Roam Annotation 0.2.0** adds citations, saved side chats and links you can share in a message. Tested on Pi Roam 1.12.0. [Changelog](annotation/CHANGELOG.md).

**Sidebar Projects 0.2.2** is the first public Sidebar release, tested on Pi Roam 1.11.0. [Changelog](sidebar/CHANGELOG.md).

**GenUI 0.4.0** adds [image galleries and native picture previews](genui/README.md#browse-images-together). You can also [mark a paused video frame](genui/README.md#mark-a-video-frame) and attach it to a draft. [Changelog](genui/CHANGELOG.md).

Review updates in **This Pi → Plugins**. If you already added this library, update that source and turn on the plugin you want. No second source is needed. Each plugin’s guide links to its own release notes and credits.

This is my independent collection, not an official Earendil distribution.
