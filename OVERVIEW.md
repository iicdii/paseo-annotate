Annotate lets you reply to parts of an agent's answer. Select text in a reply, choose Add to chat, and type an optional comment. The passage becomes a chip above the message box, so your own prompt stays clean. Add as many chips as you like, remove any of them with its X, and send them all with your next message.

Annotated text stays highlighted in the reply with a number badge that matches its chip, even after you scroll away and back. Hover a chip above the message box, or a quote card on a sent message, to read the full passage and comment. Click a chip or sent quote card to jump back to the quoted passage in the reply and briefly flash its highlight. Click a number badge in the reply to edit or clear that annotation's comment in place, or delete the annotation with a short Undo notice. When five or more quote chips build up, the attachment tray caps at two scrollable rows so it stays out of the way. Removing a chip or sending the message clears its highlight.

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

- Paseo 0.18.2 or later.
- Selecting text, highlights and badges work in the desktop and web apps. On iOS and Android, system text selection cannot be extended by plugins, so only the attachment search is available there.
- Paseo has no plugin API for selecting chat text, so the plugin reads the app's markup. A later Paseo release may need a plugin update.
- The attachment menu label comes from Paseo and reads "Attach" followed by the source name in every language.
- The UI is translated into the nine languages the Paseo app ships. Translations other than English and Korean have not been reviewed by native speakers.
