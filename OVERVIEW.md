Annotate lets you reply to parts of an agent's answer. Select text in a reply, choose Add to chat, and type an optional comment. The passage becomes a chip above the message box, so your own prompt stays clean. Add as many chips as you like, remove any of them with its X, and send them all with your next message.

Annotated text stays highlighted in the reply with a number badge that matches its chip, even after you scroll away and back. Hover a chip above the message box, or a quote card on a sent message, to read the full passage and comment. Click a numbered chip or sent quote card to jump back to the quoted passage in the reply and briefly flash its highlight. You can also preview quotes and jump to numbered passages from the expanded attachment list in the composer or a sent message. Click a number badge in the reply to edit or clear that annotation's comment in place, or delete the annotation with a short Undo notice. Removing a chip or sending the message clears its highlight.

## Review your quotes and use shortcuts

Open **Annotation N** above the composer to see all quotes in order, including search results (¶). Tap a numbered comment to edit it even when the reply is off screen. Save an empty comment to clear it. Use the return arrow to revisit the source in the Electron desktop app or on the web. After deleting a quote here, you have five seconds to undo the latest deletion, even if the list is empty.

In the Electron desktop app or on the web, select reply text and press **Mod+Shift+L** to comment or **Mod+Alt+L** to quote immediately. Mod is Cmd on macOS and Ctrl elsewhere. Change the keys under Settings → Shortcuts.

## What the agent receives

Each chip adds a block after your message:

```
[Annotation 2]
> the passage you selected
Comment: your comment
```

The format is the same in every app language. Code selections keep a code fence. Formatting such as lists, emphasis and links is kept as Markdown when Paseo can serialize the selection. When the selected text is short or appears more than once in the same reply, the block also includes the nearest heading and a short snippet of surrounding text so the agent can tell which occurrence you meant.

## Attaching from earlier replies

The composer's attachment menu gets an Annotation entry. It searches paragraphs of earlier replies, starting with the chat on screen, and attaches the one you pick. These chips carry no number and no comment.

## Data

Selected text, optional brief surrounding context from the same reply, and your comments go to the agent's provider with your message, like anything else you send. The attachment search reads recent chat history on the daemon. To restore highlights after the app reloads, and to show hover previews on sent quote cards, the app keeps the passage, surrounding context, comment and position of recent annotations in local storage for up to seven days (removed chips that were not sent are dropped after a minute). Nothing is sent anywhere else.

## Requirements and limits

- Paseo 0.22.0 or later.
- Selecting text, highlights, badges, jumps and shortcuts work in the Electron desktop app and on the web. The iOS and Android apps and the experimental GPUI desktop app support only the attachment search and the quote list.
- Paseo has no plugin API for selecting chat text, so the plugin reads the app's markup. A later Paseo release may need a plugin update.
- The attachment menu label comes from Paseo and reads "Attach" followed by the source name in every language.
- The UI is translated into the nine languages the Paseo app ships. Translations other than English and Korean have not been reviewed by native speakers.
