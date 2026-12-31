# GenUI changelog

## [0.5.0] — mixed media carousel

- Swipe between pictures and videos in one carousel, or use the arrows. Press play to start a video. Leaving the slide pauses it. Returning keeps your place.
- Open a picture to zoom. Image-only galleries still offer Compare and Grid. Private picks and video-only previews stay separate.
- GenUI no longer offers **Mark frame** or **Open in file viewer**. You can still retry a failed preview or open an ordinary file link in Pi Files.
- Tested on Pi Roam 1.11.0 and 1.12.0. Reload open chats after updating.

## [0.4.0] — image galleries and native picture preview

- Compare two images side by side, swipe through a carousel or switch to a grid. Open any image in Pi’s view-only picture preview, then close it to return to the selected image. Adjacent images in earlier answers also group together.
- Each reader still needs inline display and Pi Files access. The expanded viewer checks each image as you navigate. The agent can now select an eligible original outside the working folder when asked. Its path can appear in tool history. Ask to choose privately if you don’t want to share the path.
- Mark a paused video frame and attach a PNG to your draft. **Attach copy** uploads it to session storage immediately, even before you send the message. Still images remain view-only.
- Draft fields save after a pause or when you leave the field. Send uses your latest text.
- Tested on Pi Roam 1.11.0 and 1.12.0. Reload open chats after updating.

## [0.3.0] — personal inline media controls and shared Live state

- Choose whether GenUI shows inline pictures and videos for you across this Pi. Pick a duration, show just the current answer without changing the setting, or block inline media. Change the setting under **Your settings → Your preferences → Inline pictures and videos** or **Media access**.
- Inline display is separate from Pi Files access and private file approvals. Withdrawal hides previews and stops playback on updated pages, but cannot recall loaded content or invalidate previously issued links. Reload a page left open across the update before relying on the new controls.
- Experimental Live tools can create, read and update session-shared collections. This is the state and permission foundation, not a production inline list, board or custom HTML view.
- Tested on Pi Roam 1.11 and 1.12. Version 0.2.0 does not enforce the inline display setting, and Live references stay inert on downgrade.

## [0.2.0] — private media previews and a searchable gallery

- When you ask to preview an image or video outside the working folder, choose the original privately in Pi Files. Allow one preview or grant access to a file or folder for this session. The default is one hour. Other readers make their own selections. This does not extend anyone’s Pi Files permissions.
- Review or revoke session grants in **Media access**. Revocation stops new previews, not links Pi Files already issued. Video links can continue working for up to an hour.
- Search the gallery by task or component, edit examples and run them without sending a reply. Use keyboard controls or the step buttons to adjust sliders precisely.
- Review and send replies on narrow screens, even with larger text. Round buttons wrap and keep a touch target at least 44 pixels tall on phones. **Send reply** replaces **Submit**.

## [0.1.0] — inline project media

This is a version-label reset from 2.2.0; the plugin code is unchanged.

- Preview original images and videos from the conversation’s working folder when explicitly requested. No re-upload or duplicate export.
- Keep registered previews in their original conversation and machine. Every reader still uses Pi Files access. Video controls, file-viewer fallback and ordinary file links stay unchanged.

## [2.1.0] — first collection release

- Standalone everyday decisions stay in the transcript. A standard option tap selects only; an explicit Send reply submits. Eligible harmless choices retain labeled one-tap sends, with optional notes and deferral going to a draft.
- Replies show a compact Sent or Queued receipt, with the exact text available on demand. A reserved request without a receipt stays delivery-unconfirmed and can only retry the same request.
- Align option and deferral controls, and present exact reply previews in the chat font. Keep approval requests, multi-question rounds and connected reviews on their existing paths.
- Resolve the offline renderer's draft-only shim correctly with symlinked dependencies. No additional runtime dependency or asset.
- Put standalone sensitive choices in the inline layout too: options stay above the controls, with no sticky Round toolbar. An explicit selection, exact preview and explicit send remain required; native approval requests are unchanged.
- Keep multi-question Round summaries and reply controls at the end of the form, in chat and when expanded.
- Sync typed notes and reply edits after a short pause or on blur, rather than per keystroke. Sending flushes the exact draft before delivery.
- Add explicitly attached images and videos to finished replies. Use the session’s uploads and Pi’s own file permissions; play video inline without autoplay and keep the standard file viewer available.
- Render older `Markdown(...)` calls through the existing sandboxed `Text(...)` component, without rewriting transcript source or enabling new capabilities.
