# Revision history and draft recovery

## Compare saved revisions

Open **History → Page revisions** in the visual editor, or **Template revisions** while editing a site template. Entries also have a revision action in the content library. The comparison follows the [WordPress revisions workflow](https://wordpress.org/documentation/article/revisions/).

- The slider, **Older**, **Newer** and the first list all select the revision to restore. The second list compares it with the current draft or any of the other available revisions.
- Plinth lists the most recent 100 earlier snapshots for the entry. Each timestamp records when a save replaced the snapshot. **Replaced by** identifies the person who made that save. Times use the site’s preferences.
- The comparison matches nested blocks by ID. It shows changes to wording, settings, entry fields, block order, additions and removals. Long fields may be highlighted as a whole. Password references stay hidden.
- **Restore to draft** uses the first selection. In the visual editor, use **Undo** or **Redo** to revisit the change. Publishing remains a separate action.

Plinth checks the selected revision against the current draft, even when you compare two older revisions. If its address is taken or its former parent is missing, **Restore to draft** stays unavailable. Choose **Keep current slug and parent** for a page or **Keep current slug** for a post to restore the other changes. The comparison still shows the original snapshots.

Check any child addresses shown above the comparison. For example, restoring a parent’s old slug could change `/studio/team` to `/about/team` when you publish. Public children keep their own visibility even if the parent becomes a draft. Their addresses still include the parent’s slug.

Older records can remain in storage after they leave the list. Administrators can [preview a one-time cleanup](../operations/limits.md#storage-and-retention). This can permanently remove older revisions, releases and saved draft recovery copies. Review media references and verify your backup first.

## Compare whole-site releases

Administrators can open **History → Published versions** and choose **Compare** beside a recent version or **Browse all releases**. Each release has a version number and publication date in the site's time zone. Releases don't record the publisher.

1. Choose the **Version to restore**. In **Compare with**, keep **Current draft** or select another published version. Each list has its own **Older** and **Newer** buttons for batches of 30 releases.
2. Read the changes from the first selection to the second. For example, **Added** means the item exists only in the second selection. Search by name, filter by area and open a section to inspect its changes. Use **All changes** to return to the list. Sections and individual changes appear 12 at a time. Long fields show an excerpt around the first difference.
3. Review page, post, template and pattern changes, including nested blocks and ordering. Site sections cover preferences, global styles, active themes and plugins, package versions and changes to menus and content types. Passwords, private discussion terms, custom field values, embedded HTML and plugin configuration values stay hidden in this view.
4. Check the counts beside **Restore version**. They always compare the first selection with the **current draft**, even when you compare two old releases. Removed entries disappear. Overwritten entries keep their IDs but change content. The count of affected entries with unpublished work includes edits by other authors.
5. Check shared changes, template names and any package downgrades. Save local edits, pause other writers and verify a current [backup](../operations/backup.md). Choose **Restore version** and confirm. If the draft changes, reopen the comparison. Plinth saves a [recovery copy](#recover-a-saved-draft) and reloads the editor with an empty Undo history.
6. The public site stays unchanged until publication. Review previously withdrawn pages, scheduled entries and settings before anyone publishes the whole site. A page that was public in an old release can become public again, including in feeds.

A release covers the site content and configuration saved at publication. Restoring it does not roll back accounts, comments, uploaded files or operator-installed code. This is not a full [backup](../operations/backup.md).

## Recover a saved draft

From v0.5.0, replacing a draft with a published version, a recovery copy or a [JSON replacement](../operations/transfer.md#plinth-json) saves the previous **whole server draft** in the same database transaction. If Plinth cannot save the copy, the replacement fails. You can recover even a draft-only entry saved just once. This works after a restart and before a first publication.

1. As an administrator, ask editors to save and pause. Open **History → Draft recovery copies** in the builder. Find the copy number from the confirmation, or match its time and reason. Use **Older** or **Newer** to browse in batches of 30.
2. Open a change to check the saved version on the left against the current draft. Check removed and overwritten entries, unpublished work, shared settings, templates and older packages. Restoring replaces everything in the draft. It does not merge individual changes.
3. Choose **Restore copy**, check the number and confirm. Plinth checks permissions, authors, referenced page passwords, installed extensions and draft validation again. Resolve any error before retrying. If another editor saved, reopen the comparison.
4. The builder reloads. Check the restored work and note the new copy number. The previous draft remains recoverable. Visitors see no change. A publisher must [review the site again](publishing.md#review-a-site-release) before publishing it.

Only administrators can inspect or restore these copies. They contain private content and settings. They share the database with the site and reference uploaded files. They exclude accounts, form responses and unsaved browser edits. Keep independent [backups](../operations/backup.md). Ordinary saves, merges, permanent deletions and retention cleanup do not create copies. Existing copies can still hold older material and block media deletion. They stay until an administrator [previews and approves cleanup](../operations/limits.md#storage-and-retention).

[Practise recovering a heading](../tutorials/practice-site.md#recover-a-saved-draft) in a short video.

## Recover unsaved edits

If a tab closes or reloads before its save finishes, reopen the visual editor in the same browser and signed-in session. When there is a recoverable copy, Plinth shows a comparison against the current server draft. A second live editor tab keeps its own copy.

- **Restore draft** applies the reviewed edits through the normal draft save and Undo history.
- **Review conflicts** appears when an edit overlaps another change. Choose each version to keep. The [collaboration checks](collaboration.md) also run if the server draft changes again during recovery.
- **Review later** leaves the copy for a future visit. **Discard copy** asks for confirmation before removing it. Neither choice changes the server draft.

Recovery is best effort. A crash before encryption finishes, a full browser storage quota or clearing site data can prevent recovery. Keep the tab open until the editor says **Saved**. A recovery warning does not prevent normal server saves.

## Privacy and retention

The 24-hour limit below applies to unsaved edits in the browser. The server keeps [saved draft recovery copies](#recover-a-saved-draft) until an administrator approves cleanup.

The browser uses local storage, Web Locks and Web Crypto in a secure context, including localhost. It encrypts the changed entry trees, their previous versions, page order and changed site fields using [AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) with a fresh random IV per write. The key comes from the current site and editing session and stays out of local storage, draft content and published pages. Before owner setup, all local editors share one local administrator identity.

Successful saves clear the submitted working copy. Newer typing stays recoverable. Sign-out, credential changes and a new sign-in clear recovery records on that browser origin. A revoked or expired session cannot retrieve its previous key. Unclaimed copies expire after 24 hours and the editor removes expired records when next opened. Encryption does not protect an unlocked editing session from other people or scripts with access to that session.
