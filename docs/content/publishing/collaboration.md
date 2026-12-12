# Working together in the builder

Use **Editorial notes** in the builder toolbar. On a new page, notes and the presence indicator become available once the first draft save succeeds. A second tab or another editor on the page appears in the presence indicator. Open the notes panel to see who is editing and which block they selected. Visible tabs check in every 12 seconds. A new collaborator can take that long to appear. When someone else is here, the builder checks their position roughly once a second. Presence expires after 45 seconds without a check-in.

The canvas shows a collaborator’s name and selected block. In headings and paragraphs, a colored line shows their caret and a tint shows their selected text. The exact position appears only when you both have the same saved version. During unsaved edits, other people see a block outline. Preview and distraction-free mode hide the markers. Cursor offsets are held in memory and expire with presence. They are never published.

## Page and block notes

Choose **This page** or **Selected block** before adding a note. A block must be saved to the draft first. Select a conversation’s block label to jump to that layer. Removing a block keeps its conversation under **Removed block**.

To discuss specific wording, select up to 280 characters within one text block in the canvas, then click **Editorial notes** or press Ctrl+Alt+M (Command+Option+M on a Mac). Confirm **Selected text** under **Attach to**. Plinth checks the quote against the saved block. Save recent edits before attaching a quote. Clicking the quote jumps to the block and briefly highlights the phrase at its original position or at a unique new position. If it has changed or is ambiguous, Plinth opens the block and keeps the original quote for context. The quote is a snapshot and does not expand as you type.

People who can edit the current page can read its conversations, reply, toggle reactions, resolve a conversation and reopen it. Only the writer can edit a note. Its writer, an editor or an administrator can delete it. Remove replies first or resolve the thread to keep the conversation intact. A stale note edit is rejected so another tab’s changes survive.

Notes, mentions, quoted selections and read receipts use separate SQLite tables. They stay out of published HTML, draft content, revisions and visitor comments. The server checks the stored page, current account and same-origin editor headers on every request. Application passwords cannot access the notes API. Before account setup, local tabs share the local administrator identity.

## Mentions, search and unread notes

Type `@` at the start of a note or after a space. Filter by display name and choose a person with the pointer or the arrow keys and Enter. Escape closes the suggestions. You can mention up to ten other people per note or reply. Choose from the picker to create a mention. Simply typing someone's name leaves plain text. The list excludes you and anyone who cannot edit the saved page. Only administrators can collaborate on templates.

The toolbar badge prioritizes unread mentions (`@2`), then unread messages, then the open conversation count in gray. Use **Open**, **Resolved** or **All** and filter by **Unread**, **Mentions** or **Selected block**. Search matches the writer, quote and text, including replies. **Mark as read** applies to all messages in the displayed conversations for your account. Editing a message makes it unread again for others. Reactions and changes to a conversation’s status do not.

On a hosted primary site with [mail configured](../admin/mail.md), an administrator can enable editorial note email under **Settings → General** and publish the site. This is off by default. A new conversation can notify the entry's author. Choosing someone in a note, reply or edit can notify the newly mentioned person. Plinth checks current editing access and skips the writer. Each recipient can get one notice per five minutes, with up to 30 recipients per five minutes per process. Email contains a sign-in link to the note and omits names, page titles and message text. Delivery failures leave the note available to collaborators.

## Concurrent editing

Each builder tab keeps a copy of its last saved draft and the corresponding version. An idle, saved tab loads newer drafts automatically. While typing in a heading or paragraph, you can receive a change that leaves your selection intact. If the other writer adds text above your caret, it stays beside the same words. A focused inspector field, an active input method, a drag, an open dialog, a hidden tab or a conflicting selection delays replacement. If **Sync pending** appears, finish the field or press Escape to let Plinth sync.

On a version conflict the builder compares its original draft, local work and the latest server draft. Page and block IDs identify entries even when they move within a list. Changes to different pages, blocks or independent fields combine automatically. Undo and redo snapshots also receive the other editor’s changes. The save uses the latest version and retries after concurrent writes, up to three attempts.

Two writers can change separate passages in one heading, paragraph, pullquote, verse, details body or media text block. The merge preserves links, formatting and footnotes. It uses the changed span for each writer and requires unchanged text between them. A change that spans several edits, touches the same character, affects a shared pattern or involves a bound field can still need review.

For each overlap choose **My edit** or **Current server edit**. Expand **Original value** to compare. Text and its inline formatting are one choice. Ordered values without stable IDs, such as slides or padding, are also treated as a unit. Incompatible moves to different parents can require choosing a complete draft. **Download my draft** saves a private JSON copy of local work before a decision.

**Review later** leaves the unsaved work in the current tab and pauses saves until **Review edits**. Keep the tab open or download the draft before leaving. A stale publication is paused. Check the merged draft and publish again when ready.

## Connection problems

If a request fails, keep the tab open. **Download my draft** stores a private JSON copy on your device. **Retry save** sends the changes through the usual merge checks. When your browser comes back online, Plinth retries disconnected draft saves unless a conflict or a change in access needs attention. If the session expired, sign in again in the other tab, then retry.

**Publication not confirmed** means the response never arrived or the server rejected the release. Check the live site and History before publishing again. The retry button saves only the working draft. For a closed or refreshed tab, see [browser recovery](revisions.md#recover-unsaved-edits).

## Copy error details

Open **Error details** on a save or publication warning, a dashboard error notice or a form that offers the control. The report shows the action, a public message, the HTTP status when available and a suggested next step. **Copy details** copies exactly the report shown. If the browser blocks clipboard access, the report is selected for your device’s Copy command. Plinth sends no report automatically.

The report uses a fixed set of messages. A custom plugin or server error may appear in the local warning, while the report gives a general description. It omits page titles, drafts, account information, links, credentials, request data and stack traces. Review the text before sharing it. **Download my draft** creates a separate private file that can contain unpublished content.

Dashboard error notices stay visible until you dismiss them or another notice replaces them. A conflict in the builder still requires **Review edits**. Copying a report does not retry the action, resolve a conflict or publish content.

## Integration

The builder calls `startCollaboration` with the initial site, version, user and callbacks for reading and applying editor state, selecting a block, retrying a save and displaying notices. Keep saves serialized and use the returned `revision` to mark only the submitted changes saved. Normal saves leave the live editor selection and text inputs alone.

The server handles `POST /api/collaboration` with `createCollaboration(db, accounts, store, mail)`. A heartbeat sends `action: "ping"`, `actorId`, `clientId`, `pageId`, optional `selected` block ID and a `notes` flag. The response includes the draft version, other editors, counts for open conversations, unread messages and unread mentions, and optionally the note list and eligible mention candidates. The heartbeat uses `store.editing(pageId)` to check the current page without copying the whole site. Only a newer version triggers a separate request for the account’s permitted draft.

The lighter `presence` action returns only the version, entry ID and permitted peers. A saved selection uses `cursor` with a matching `version` and UTF-16 offsets `start` and `end`. Closing the tab sends a best-effort `leave`. Neither request includes the selected text. A stored quote in a note is separate.
