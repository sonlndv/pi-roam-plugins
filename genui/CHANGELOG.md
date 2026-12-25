# GenUI changelog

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
