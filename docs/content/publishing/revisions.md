# Revision history and draft recovery

## Compare saved revisions

Open **History → Page revisions** in the visual editor, or **Template revisions** while editing a site template. Entries also have a revision action in the content library. The comparison follows the [WordPress revisions workflow](https://wordpress.org/documentation/article/revisions/).

- The slider, **Older**, **Newer** and the first list all select the revision to restore. The second list compares it with the current draft or any of the other available revisions.
- Plinth lists the most recent 100 earlier snapshots for the entry. Each timestamp records when a save replaced the snapshot. **Replaced by** identifies the person who made that save. Times use the site’s preferences.
- The comparison matches nested blocks by ID. It shows changes to wording, settings, entry fields, block order, additions and removals. Long fields may be highlighted as a whole. Password references stay hidden.
- **Restore to draft** always restores the first selection. In the visual editor, use **Undo** or **Redo** to revisit the change. Restoring creates a draft change. Publishing remains a separate action.

Older records can remain in storage after they leave the list. Administrators can [preview a one-time cleanup](../operations/limits.md#storage-and-retention). This can permanently remove older revisions and releases. Review media references and verify your backup first.

## Compare whole-site releases

Administrators can open **History → Published versions** and choose **Compare** beside a recent version or **Browse all releases**. Each release has a version number and publication date in the site's time zone. Releases don't record the publisher.

1. Choose the **Version to restore**. In **Compare with**, keep **Current draft** or select another published version. Each list has its own **Older** and **Newer** buttons for batches of 30 releases.
2. Read the changes from the first selection to the second. For example, **Added** means the item exists only in the second selection. Search by name, filter by area and open a section to inspect its changes. Use **All changes** to return to the list. Sections and individual changes appear 12 at a time. Long fields show an excerpt around the first difference.
3. Review page, post, template and pattern changes, including nested blocks and ordering. Site sections cover preferences, global styles, active themes and plugins, package versions and changes to menus and content types. Passwords, private discussion terms, custom field values, embedded HTML and plugin configuration values stay hidden in this view.
4. Check the counts beside **Restore version**. They always compare the first selection with the **current draft**, even when you compare two old releases. Removed entries disappear. Overwritten entries keep their IDs but change content. The count of affected entries with unpublished work includes edits by other authors.
5. Check a current [backup](../operations/backup.md) before replacing the whole draft. If the draft changes, reopen the comparison. **Undo** is limited to this editing tab and can be lost on reload. A draft-only entry may have no revision to recover.
6. The public site stays unchanged until publication. Review previously withdrawn pages, scheduled entries and settings before anyone publishes the whole site. A page that was public in an old release can become public again, including in feeds.

A release covers the site content and configuration saved at publication. Restoring it does not roll back accounts, comments, uploaded files or operator-installed code. This is not a full [backup](../operations/backup.md).

## Recover unsaved edits

If a tab closes or reloads before its save finishes, reopen the visual editor in the same browser and signed-in session. When there is a recoverable copy, Plinth shows a comparison against the current server draft. A second live editor tab keeps its own copy.

- **Restore draft** applies the reviewed edits through the normal draft save and Undo history.
- **Review conflicts** appears when an edit overlaps another change. Choose each version to keep. The [collaboration checks](collaboration.md) also run if the server draft changes again during recovery.
- **Review later** leaves the copy for a future visit. **Discard copy** asks for confirmation before removing it. Neither choice changes the server draft.

Recovery is best effort. A crash before encryption finishes, a full browser storage quota or clearing site data can prevent recovery. Keep the tab open until the editor says **Saved**. A recovery warning does not prevent normal server saves.

## Privacy and retention

The browser uses local storage, Web Locks and Web Crypto in a secure context, including localhost. It encrypts the changed entry trees, their previous versions, page order and changed site fields using [AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) with a fresh random IV per write. The key comes from the current site and editing session and stays out of local storage, draft content and published pages. Before owner setup, all local editors share one local administrator identity.

Successful saves clear the submitted working copy. Newer typing stays recoverable. Sign-out, credential changes and a new sign-in clear recovery records on that browser origin. A revoked or expired session cannot retrieve its previous key. Unclaimed copies expire after 24 hours and the editor removes expired records when next opened. Encryption does not protect an unlocked editing session from other people or scripts with access to that session.
