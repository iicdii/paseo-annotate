[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

# Annotate for Paseo

[![npm](https://img.shields.io/npm/v/paseo-annotate?label=npm&color=blue)](https://www.npmjs.com/package/paseo-annotate)
[![paseo plugin](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fplugins.paseo.sh%2Fplugins%2Fiicdii%2Fannotate.json&query=%24.artifact.version&prefix=v&label=paseo%20plugin&color=blue&cacheSeconds=3600)](https://paseo.sh/plugins/iicdii/annotate)
[![ci](https://img.shields.io/github/actions/workflow/status/iicdii/paseo-annotate/ci.yml?branch=main&label=ci)](https://github.com/iicdii/paseo-annotate/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/paseo-annotate?label=license&color=blue)](LICENSE)

Quote multiple parts of an agent's reply without cluttering your prompt box. Select a passage, click **Add to chat**, add an optional comment, and it attaches as a chip above the input. Quoted passages stay highlighted in the reply with matching number badges.

See [OVERVIEW.md](OVERVIEW.md) for what it does, what the agent receives, and the data it keeps.

<table>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/en-1-select.png" alt="Selected text in an agent reply with the Add to chat selection bar" width="100%" />
      <br />
      <sub>1. Select text and click Add to chat</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/en-2-comment.png" alt="Comment card open below the selected passage while typing a comment" width="100%" />
      <br />
      <sub>2. Add an optional comment</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/en-3-chips.png" alt="Two highlighted passages with number badges 1 and 2 matching compact chips and the Annotation 2 pill above the message box" width="100%" />
      <br />
      <sub>3. Highlights, badges, and chips</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/en-4-preview.png" alt="Hover preview card open above Annotation 1 showing the full quoted passage and comment" width="100%" />
      <br />
      <sub>4. Hover any chip to preview the full quote and comment</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/en-5-edit.png" alt="Compact inline edit pill open above badge 2 with the comment input, delete button, save button, collapsed summary, and Annotation 3 pill" width="100%" />
      <br />
      <sub>5. Click a badge to edit or delete in place</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/en-6-list.png" alt="Annotation 3 popover open above the message box listing all three quotes with comments, jump buttons, and delete buttons" width="100%" />
      <br />
      <sub>6. Open Annotation N to review, edit, or jump in one list</sub>
    </td>
  </tr>
</table>

## Install

Requires Paseo 0.22.0 or later. Enable plugins under **Settings → Plugins**, then install from the Paseo plugin registry:

```bash
paseo plugin add iicdii/annotate
```

Or install directly from npm:

```bash
paseo plugin install npm:paseo-annotate
```

## Keys

These keys work in the Electron desktop app and on the web. Mod means Cmd on macOS and Ctrl elsewhere. Rebind the selection shortcuts in Settings → Shortcuts.

| Where                 | Key                       | Effect                        |
| --------------------- | ------------------------- | ----------------------------- |
| Selected reply text | Mod+Shift+L | Open the comment card |
| Selected reply text | Mod+Alt+L | Quote immediately without a comment |
| Comment field         | Enter                     | Add the chip or save the edit |
| Comment field         | Shift+Enter               | New line                      |
| Badge editor  | Cmd+Backspace / Ctrl+Backspace | Delete the annotation    |
| Comment field         | Esc                       | Cancel                        |

## How it works

- Chips are attachments from the plugin's own attachment source, added with the composer API (`client.composers({ agentId })`, `addAttachment`). The composer owns them: its X removes them and sending clears them.
- Hovering a chip in the message box, or a quote card on a sent message from the current session, shows a preview card with the full passage and comment. You can move the pointer into the card to scroll or copy long quotes.
- Clicking a numbered chip or sent quote card scrolls the chat back to the quoted passage and briefly flashes its highlight, even when the virtualized list has unmounted that reply. Previews and jumps also work when you expand the attachment list in the composer or a sent message.
- Clicking a number badge in the reply opens a compact comment editor to add, change, or clear the comment, or delete the annotation right away with an Undo toast that restores its comment and original chip position.
- Open **Annotation N** above the composer to review numbered and search (¶) quotes in attachment order. Edit numbered comments or jump to their source. Undo the latest list deletion within five seconds. Selection, highlights, jumps, and shortcuts require the Electron desktop app or the web. The mobile apps and the experimental GPUI desktop app support search and the list only.
- When a quoted passage is short or repeats in the same reply, the text sent to the agent automatically adds the nearest section heading and a short surrounding snippet (while keeping chips concise) so the agent knows which occurrence you meant.
- Highlights use the CSS Custom Highlight API, and badges sit in an overlay of their own, so the plugin never edits the chat's DOM. When the virtualized chat list re-renders a reply, the passage is found again from its text and surrounding context.
- The selection bar and comment field read Paseo's markup. Every selector the plugin relies on is in [`client/dom/host.ts`](client/dom/host.ts).
- With several connected hosts, the app runs one plugin instance per host. They share one selection bar and one set of highlights through `globalThis`, and each instance answers for the chats of its own host.

## Develop

```bash
pnpm install
pnpm typecheck
pnpm test
paseo plugin install "$PWD"   # first time
paseo plugin reload annotate
```

## License

MIT
