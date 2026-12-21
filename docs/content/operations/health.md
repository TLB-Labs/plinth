# Site health

In **Tools → Site health**, select **Run checks**. Results describe this site at the time of the request. Follow a finding’s link to the relevant editor, then run the checks again. Nothing is changed, sent to an external service or scheduled in the background.

The read-only `GET /api/health` endpoint requires administrator access. Application passwords cannot use it. In local setup mode the report warns when the site has no owner. **Copy system info** copies only Plinth, Node.js and SQLite versions, the database journal mode, counts and sizes. It omits example paths, personal information, site addresses, plugin values and filesystem locations.

**Saved draft** shows the exact byte count of the saved site as UTF-8 JSON. It flags the draft for review at 90% of the 32 MiB limit. At that point, review large entries and embedded content before adding more. Removing history cannot shrink the working draft.

**Release history** counts retained full snapshots and shows their total size, the bytes retained from the last 30 days and the latest snapshot size. A single-entry publication also saves a full snapshot. Compare the figures after a few typical publications. Older releases you have deleted no longer count. Follow **[Storage and retention](limits.md#storage-and-retention)** and select **Preview cleanup** with every field blank to inspect all storage categories without removing anything.

### Temporary uploads

If the server stops during an upload, the unfinished file can still take up disk space. At startup Plinth removes its temporary uploads when the recorded writer process has exited. A running or reused process ID, an uncertain owner or a file from an earlier version can leave a temporary file behind.

**Temporary uploads** shows a separate count and size while these files exist. Let current uploads finish, then run the checks again. If the warning persists, stop all writers before inspecting the site's `uploads/` directory. New temporary names start with `.plinth-upload-` followed by a process ID and a UUID. Older versions wrote a dot followed by a UUID. Verify that each file is an abandoned upload before removing it. Leave unrelated hidden files and folders alone. Restart and upload the original again. Backups include only indexed originals.

## Traffic checks

From v0.2.2, use these read-only checks on each site's own address. Neither requires sign-in. They return no account, plugin or filesystem details.

| Request | How to read the result |
| --- | --- |
| `GET /api/live` | HTTP 200 with `{"running":true}` means the process can answer on this host. |
| `GET /api/ready` | HTTP 200 with `{"ready":true}` means the site can serve its current output. HTTP 503 with `{"ready":false}` means to keep visitor traffic off this site and check **Plugins**. |

Use the second check for traffic routing. Keep a private way for the operator to sign in during maintenance. An unpublished site can be ready for setup. After a failed refresh, a site can remain ready while its last valid pages are safe to serve. Verify an actual page before switching traffic.

When **Site health** reports **Plugin recovery**, follow the link to **Plugins**. Identify the plugin, the failed step and whether it affects the draft or the published site. Follow the [recovery guide](troubleshooting.md#a-plugin-prevents-startup). A plugin that no site uses can appear here without interrupting traffic.

## Sign-in security

Open **Tools → Sign-in security** at `/admin/tools#security` in v0.2.0 or later. Choose **Refresh** to review this site. The read-only `GET /api/account/security` endpoint is for browser administrators, including the local administrator before owner setup. It returns counts and configuration flags without names, addresses or credentials.

- Create the owner locally before sharing a site. Check administrator and active account coverage, then ask each administrator to enable [two-step sign-in](../admin/accounts.md#two-step-sign-in). An authenticator key warning means the site operator should check the [original site key](backup.md#authenticator-key).
- Review sessions and application passwords. The totals cover everyone. **My profile** lets you revoke your own unrecognised sessions or unused credentials. An administrator can deactivate a compromised teammate under **People**.
- Close public registration in **Settings → Membership** and publish if visitors no longer need it. Use [HTTPS](hosting.md) for remote sign-in.
- Failed password and code checks include reauthentication for account changes. Plinth counts blocked attempts and uses of recovery codes separately. Review unexplained increases with the team and secure affected accounts.

These activity counters reset when the site process restarts. Passwords and second factors have separate limits of six failed or pending checks per account and 30 per [source network](hosting.md#visitor-addresses-behind-a-proxy) in a rolling minute. From v0.6.0, [signed-in security changes](../admin/accounts.md#enforcement) use separate counters from public sign-in. Wait a minute after hitting an attempt limit.

The process runs up to four password checks at a time, including at most two per source network across all sites and protected pages. Up to eight more checks can wait for one second. Two waiting places are reserved for signed-in account work. A network can have one waiting request of each kind. A full queue, an expired wait or an attempt limit returns HTTP 429. Retry after pressure subsides. Use one Plinth process per site and apply request limits at the trusted hosting proxy too.

## Data permissions

On POSIX systems, **Site health** flags group or other access to the data directory, the database or its SQLite journal files. Plinth creates a new data directory with mode `0700` and new databases with mode `0600`, including in an existing directory. SQLite derives journal permissions from the database. Plinth leaves existing permissions in place.

If you see a warning, have the operator check ownership and permissions for the site. Stop Plinth before correcting them. Restrict the data directory to the server account (`0700`) and `plinth.sqlite` and any adjacent `-wal`, `-shm` or `-journal` files to `0600`. Keep those files together. Restart and run the checks again. The check reads mode bits only. Review any additional access controls on the host separately.

## Release files

On a packaged installation of v0.2.0 or later, **Run checks** compares the installed Plinth runtime and bundled plugins with the local SHA-256 inventory generated when the package was built. The inventory is `plinth-integrity.json` in the runtime package. A source checkout has no release baseline, so the report skips this check. It runs only when an administrator requests Site health.

The report counts missing, changed or unreadable files, unexpected executable files, and links or special files. It skips linked targets and files with an unexpected size. Limits on file size, total bytes and directory entries keep the check bounded. A missing, unreadable or invalid inventory, or an incomplete check, needs attention. The check excludes dependencies, the site's own plugins and themes, uploads and the database.

A match only confirms agreement with the local inventory. Anyone able to replace the runtime may also replace that inventory or the checker. This provides neither a release signature nor a malware scan. If a difference is unexplained, keep the site off public traffic, preserve the changed installation for investigation and [restore a known-good build](hosting.md#rollback) from a trusted source. Use the matching dependencies and verify the new installation before resuming traffic. The check cannot repair files or update its own baseline.

## What the checks cover

- Access and privacy show whether there is an active owner and how many verified, unexpired privacy requests need review.
- Publication compares public entries in the current release with working entries and their saved timestamps. Drafts and scheduled entries can also count as new or changed. Changes only to global settings or templates do not change entry counts.
- Content checks cover non-trashed pages and posts, custom entries, enabled templates, navigation and URL fields in enabled plugin packages. The report checks root-relative page paths, simple anchors and links using the configured site URL. It skips external sites and generated routes such as search and archives. It lists up to five sources per finding. A draft destination may still be unavailable to visitors. Blank alternative text warrants review because decorative images can intentionally have empty descriptions.
- **Referenced media** checks the first 200 distinct local references in the draft and separately in the public site, if published. Plinth checks that each file exists and matches its recorded size. Uploads need a library record. Bundled starter photos can appear in blocks without a library record on blank sites.
- **Backup originals** checks every indexed upload, including unused items and Trash. Missing files, links and size mismatches can block a [backup](backup.md). Examples show the media ID and upload path. Restore the original or check its references in **Media** before deciding whether to purge it from Trash. The check does not decode or hash the files. Total upload size uses the library index and excludes starter images.
- Database size is the SQLite page count times the page size, excluding sidecar files. The saved draft version is checked against the running site. Databases up to 8 MiB also receive a SQLite quick check. Larger databases skip it to limit work during the request.

In **v0.1.0**, a blank site can flag a bundled photo under **Referenced media** even when it loads. Check the image in Preview and replace sample photos with your own uploads before publishing.

**Back up and restore** shows commands for creating a snapshot and testing recovery in a new folder. Read the [backup guide](backup.md) before restoring. Snapshots contain private data and must be kept secure.
