# Site health

In **Tools → Site health**, select **Run checks**. Results describe this site at the time of the request. Follow a finding’s link to the relevant editor, then run the checks again. Nothing is changed, sent to an external service or scheduled in the background.

The read-only `GET /api/health` endpoint requires administrator access. Application passwords cannot use it. In local setup mode the report warns when the site has no owner. **Copy system info** copies only Plinth, Node.js and SQLite versions, the database journal mode, counts and sizes. It omits example paths, personal information, site addresses, plugin values and filesystem locations.

## What the checks cover

- Access and privacy show whether there is an active owner and how many verified, unexpired privacy requests need review.
- Publication compares public entries in the current release with working entries and their saved timestamps. Drafts and scheduled entries can also count as new or changed. Changes only to global settings or templates do not change entry counts.
- Content checks cover non-trashed pages and posts, custom entries, enabled templates, navigation and URL fields in enabled plugin packages. The report checks root-relative page paths, simple anchors and links using the configured site URL. It skips external sites and generated routes such as search and archives. It lists up to five sources per finding. A draft destination may still be unavailable to visitors. Blank alternative text warrants review because decorative images can intentionally have empty descriptions.
- Media checks cover the first 200 distinct local references. Plinth checks that each file exists and matches its recorded size. Uploads need a library record. Bundled starter photos can appear in blocks without a library record on blank sites. A match does not prove the file can be decoded. Total upload size uses the library index and includes Trash, excluding starter images.
- Database size is the SQLite page count times the page size, excluding sidecar files. The saved draft version is checked against the running site. Databases up to 8 MiB also receive a SQLite quick check. Larger databases skip it to limit work during the request.

In **v0.1.0**, a blank site can flag a bundled photo under **Referenced media** even when it loads. Check the image in Preview and replace sample photos with your own uploads before publishing.

**Back up and restore** shows commands for creating a snapshot and testing recovery in a new folder. Read the [backup guide](backup.md) before restoring. Snapshots contain private data and must be kept secure.
