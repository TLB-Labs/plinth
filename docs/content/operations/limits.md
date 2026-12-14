# Storage and limits

Each site has its own SQLite database and uploads. The space a site needs depends on the size of the draft, the number of saved versions, the originals and generated images. Test a representative site on the host where you plan to run it.

## Storage and retention

Every publication stores a full snapshot of the site in SQLite, even when you publish just one entry. The size of each release depends on the content and layouts across the site. A small edit to a large site can add substantial history. Open **[Tools → Site health](health.md) → Run checks** and compare **Release history** before and after typical publishes. Use the size of the latest snapshot and the amount still retained from the past 30 days to budget for the releases you keep. Releases and entry revisions accumulate until you explicitly clean them up.

Restoring a whole release or a recovery copy, or choosing **Replace entire draft** during [import](transfer.md), also stores a full copy of the previous saved draft. These private recovery copies can contain unpublished work. Plinth keeps them indefinitely until an administrator approves their removal. They are separate from releases, entry revisions and the browser’s [unsaved edits](../publishing/revisions.md).

Administrators can open **Tools → Storage and retention**. Choose **Preview cleanup** with all fields blank for a read-only overview. The totals show the stored bytes for the draft, draft recovery copies, releases, revisions, style history, package rollbacks, form answers and active or trashed upload originals. They exclude generated variants, logs and separate backups. The database allocation also includes indexes, internal records and reusable space. Deleting records can free space for SQLite to reuse without shrinking its file.

1. [Create a backup and verify a restore](backup.md) in a separate directory. Review any requirements to keep history or responses. Export any [inbox responses](../plugins/forms.md#review-and-remove-responses) you still need.
2. Leave each category blank to keep everything in it. Set **Releases to keep** to retain the most recent releases, including the one serving visitors. **Revisions to keep per entry** treats each page, post and template separately. Both counts start at one. The draft and the live site always stay.
3. Leave **Recovery copies to keep** blank to keep them all. Enter a number to keep that many of the newest copies. Entering **0** selects every copy for deletion. Deleting a copy permanently removes the option to restore that draft from Plinth.
4. **Days of responses to keep** applies across all form inboxes on this site. A value of 7 keeps today and the previous seven complete UTC days. Only submissions strictly before the cutoff shown can be removed. Response text stays private.
5. Select **Preview cleanup**. Review each proposed removal by ID, time and size. Recovery rows include the draft version. Revision rows show the title saved at the time and the entry ID, even for a renamed or deleted entry. If there was no title, use the saved slug or the entry ID. Response rows identify the plugin. Check that the cutoff fits your policy. Changing a value clears the preview.
6. Confirm the reviewed list and choose **Delete listed records** only when ready. If the data has changed, preview again. Cleanup runs once. Nothing schedules future deletion or removes files from Media.
7. Check the live page, the draft, [history](../publishing/revisions.md) and inbox. Inspect [trashed media](../publishing/media.md) again. Drafts, recovery copies, retained releases, revisions, profile pictures and package rollbacks can still require an original. Purge a file separately only when it has no remaining references. Retained copies can also prevent removal of [uploaded fonts](../design/fonts.md).

A backup taken before cleanup still contains the removed records. Protect and expire backups separately. If you restore one, review any requests to remove personal data before putting it back in service.

Practice on the [Morrow Bakehouse workshop](../tutorials/morrow.md#review-storage-and-keep-recent-responses). The video follows one submission through a cleanup on a disposable copy.

## Working limits

| Area | Limit and behaviour |
| --- | --- |
| Builder request | Up to 32 MiB (33,554,432 bytes) including the JSON wrapper. If the request is too large, keep the tab open, choose **Download my draft** and save fewer changes at once. |
| Whole draft | Under 32 MiB (33,554,432 bytes) of UTF-8 JSON across the site. Check **Saved draft** in Site health before a large expansion. If the resulting draft is too large, download your edits and reduce the content before retrying. Cleaning up releases or revisions does not reduce this size. A single post count cannot predict the size. |
| [Draft transfer](transfer.md) | Up to 34 MiB per Plinth JSON file. The resulting draft still has to fit. |
| [Media](../publishing/media.md) | Images up to 8 MiB, audio 64 MiB, video 128 MiB, PDF 32 MiB, WebVTT 256 KiB and GLB 16 MiB. [Network settings](../admin/network.md) and a reverse proxy may restrict uploads further. |
| [Saved versions](../publishing/revisions.md) | The editor lists up to 100 revisions per entry. Published history is paged in groups of 30. These are display limits. Global style history separately keeps up to 30 snapshots. |
| [Form responses](../plugins/forms.md#review-and-remove-responses) | Each plugin inbox holds 100 responses across its forms. The dashboard warns at 90 for Plinth Forms. A full inbox refuses new submissions. |

Allow space for the backup, a separate restore and [write-ahead log growth during busy copies](backup.md#create-a-snapshot). Use [Site health](health.md) to investigate missing originals and [measure publishing and delivery](performance.md) with your own content.
