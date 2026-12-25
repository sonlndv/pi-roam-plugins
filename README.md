# Pi Roam plugins

I’m sharing the plugins I build for my own [Pi Roam](https://pi.dev) workspace. **GenUI** is the first. More plugins are coming to this repository.

## GenUI

Explore the numbers behind an answer, make decisions, and watch a video without leaving the chat.

- **Data:** compare totals in a chart, select a bar to see its rows, or open a CSV or JSON snapshot.
- **Decisions and plans:** answer several questions in one reply or leave feedback on a specific step.
- **Media:** play a video inline or open a photo beside the conversation. Previews use files in the current session’s uploads and respect the viewer’s file permissions.

## Install GenUI

As the owner, open **This Pi → Plugins → Add plugin**. Paste this source and choose **Look up**:

```text
https://github.com/sonlndv/pi-roam-plugins
```

Review the source, select **Install**, then turn on **Generative UI** (`son.genui`). The repository is the plugin source; you don’t need to download a ZIP or build it yourself. Only install code you trust: server plugins can access your Pi’s data.

Or, with Pi Roam running:

```sh
pi-roam plugin install git:github.com/sonlndv/pi-roam-plugins@main
pi-roam plugin on son.genui
```

If you already have `son.genui` from another source, don’t install a second copy. Review your existing source first. Use **This Pi → Plugins** to review and apply updates for the collection.

## Try it

Ask Pi:

> Show these sample video views in an interactive GenUI analysis. Use columns Video, Day and Views. Earthrise: Friday 320, Saturday 570, Sunday 910. Orion: Friday 170, Saturday 270, Sunday 460. Liftoff: Friday 90, Saturday 150, Sunday 260. Which video leads?

Select **Earthrise** to inspect the three rows behind its 1,800 views. For an inline media preview, attach an image or video to the same chat and ask Pi to show it inline. GenUI displays media; it doesn’t generate footage from a title.

For examples independent of your model, open **Session → + → GenUI gallery**. See the [GenUI guide](genui/README.md) and [changelog](genui/CHANGELOG.md).

## Credits

An independent collection for Pi Roam by Earendil. GenUI adapts [Paseo’s GenUI](https://github.com/anh-chu/paseo-plugin-genui) and credits its upstream authors in the [guide](genui/README.md#credits). See [LICENSE](LICENSE) and [third-party notices](genui/NOTICE.md).
