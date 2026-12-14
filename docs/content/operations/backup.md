# Back up and restore a Plinth site

Run these commands from the site project directory with Node.js 24 or newer. Both commands require a **new directory name** under an existing parent. They refuse to overwrite an existing destination. Keep backups outside the application and data directories so a deployment cannot replace them.

## Create a snapshot

```sh
npm run backup -- create /path/to/backups/studio-2026-12-12
```

The source defaults to the project's `data/` directory. For a custom location, set `PLINTH_DATA` on the create command. Run it from the project that owns the site's plugins and themes.

```sh
PLINTH_DATA=/path/to/studio npm run backup -- create /path/to/backups/studio-copy
```

The site can stay online. SQLite's online backup captures the committed database, including the current draft, releases, revisions, settings, accounts, password hashes, discussion, media metadata and any extensions stored in SQLite. The command copies original uploads listed in that snapshot, including Trash. Avoid permanently deleting uploads or changing installed extensions during the copy. If an original is missing or has the wrong size, the command fails.

For a [network](../admin/network.md#storage-and-recovery), the primary snapshot includes the child site registry. Take a separate snapshot of each child's data, including suspended sites. Preserve the site keys and origin mapping. Pause writes across all sites when you need a matching set for an upgrade.

Keep the entire directory together. The snapshot contains personal data and private content. Files are owner-only on POSIX systems. The backup is **unencrypted**. Keep an encrypted copy on separate storage with restricted access. SHA-256 checks detect accidental changes. They do not establish who created a backup. Restore only trusted snapshots.

Keep the matching project files, lockfile, operator code, configuration and runtime version separately. Choose a backup interval based on how much work you can afford to lose. Check the command's exit status, keep multiple generations and regularly test a restore from the stored copy.

## Repair missing originals

A failed backup can list missing originals by path under the data directory and by their names in Media. Check that the correct storage is mounted and readable before changing the library. Resolve permission, disk space or file size errors and retry the command to check for any remaining losses.

1. Restore referenced originals first. Recover the original bytes from a trusted copy at the exact listed `uploads/` path. Uploading a replacement through the library creates a different URL.
2. For a file you no longer need, find its name in **Media library** or **Trash**. Use **Copy URL** to confirm the path, especially when names repeat. Move the item to Trash and check [File usage](../publishing/media.md#check-file-usage). Choose **Delete permanently** only for an unreferenced item. A saved release, revision, profile or previous package can still block deletion.
3. Create a fresh snapshot, check for a successful exit and [restore it in a separate directory](#restore-to-a-new-location). Verify the recovered files at their original URLs. Keep your last good backup until the test succeeds.

## Authenticator key

On a site using [two-step sign-in](../admin/accounts.md#two-step-sign-in), Plinth creates a private 32-byte `plinth-totp.key` file beside `plinth.sqlite` on first verified setup. Back up this file separately in encrypted, access-controlled storage. Keep a matching key for each site and snapshot generation. Do not add the key to the snapshot directory, source control or a support report.

The snapshot keeps encrypted authenticator enrolments and their last accepted time steps. It excludes the key, pending sign-ins and all recovery codes. An old recovery code cannot become valid again after a restore. Without the matching key, enrolled accounts cannot sign in to a restored snapshot. A password reset cannot repair a missing key.

## Restore to a new location

```sh
npm run backup -- restore /path/to/backups/studio-2026-12-12 /path/to/studio-restored
```

Choose a destination outside the backup. The restore checks the directory inventory, file sizes, SHA-256 digests, SQLite integrity and foreign keys, credential revocation and media records. It checks for a pages array in the draft and latest release. It rejects links, unlisted files, unsafe paths and missing uploads. Use only a completed restore directory. An interrupted command may leave an incomplete destination.

1. Use a matching Plinth installation with its dependencies and bundled starter images. Application code, environment variables and the Node.js runtime are separate.
2. Compare the saved `extensions/themes/*.css.txt` and `extensions/plugins/*.ts.txt` or `extensions/plugins/*.js.txt` with the destination installation. Restore leaves these files as inert reference copies. Review any missing or changed source before manually installing trusted files in the project's `themes/` or `plugins/` directories, removing the final `.txt` suffix. JavaScript plugins run on the server and in the editor.
3. If the site uses authenticators, restore its original `plinth-totp.key` alongside the restored `plinth.sqlite` before starting Plinth. Restrict it to the server account with owner-only read and write access. Never generate a replacement for existing enrolments.
4. For a network, [restore each child](../admin/network.md#storage-and-recovery) under the matching key first. Start a separate instance on loopback from a shell without hosted origin, mail or network settings. Keep it away from public traffic and production integrations. Use a separate browser profile for the rehearsal because cookies can be shared across ports.

   ```sh
   PLINTH_DATA=/path/to/studio-restored PORT=4091 npm start
   ```

5. Sign in with an account and password from the snapshot and, when enabled, a fresh authenticator code. After switching over, each enrolled user should choose **My profile → Replace recovery codes** and save the new list. Check the live site, draft, history, uploads and comments. [Compare plugin settings and rendered pages](troubleshooting.md#a-plugin-prevents-startup) with the working installation, including blocks and content added by server hooks. Review the configured site URL and access permissions before switching over. Create new application passwords for integrations. The backup clears sessions, application passwords, invitations, recovery links and requests, and all outstanding privacy requests in the copy only. It leaves the original site signed in. [Automatic package updates](../developers/extensions.md#automatic-draft-updates) and [automatic feed refresh](../design/widgets.md#refresh-and-remove) are off on a restored site. Preserve the operator's optional `catalog.json` separately and review it before enabling updates again. Reissue any necessary requests and check whether an older backup reintroduced previously erased data.

A site without an owner account still needs its original access configuration, such as `PLINTH_PASSWORD`, or owner setup. Keep the original data directory available until you have verified the restore.

## Upgrade and roll back

Before upgrading, pause writes and take a matching set of snapshots and [authenticator keys](#authenticator-key). Keep the original installation, including its plugins and configuration. Rehearse the upgrade on a [separate restore](#restore-to-a-new-location) and leave the snapshots untouched.

Plinth v0.4.0 uses the same schema as v0.2.2 and v0.3.0. It recognizes databases from v0.2.0 and v0.2.1. It upgrades each database automatically on first startup. Visit each network child during rehearsal. A membership change from the primary site can also upgrade a child before its first visit. Restart and check sign-in, the draft, published pages, plugin settings and original uploads again.

If Plinth reports an unsupported database schema, use a release that understands that database. Do not change its version number. Earlier releases such as v0.2.0 and v0.2.1 have no such check and can write to an upgraded database.

[History cleanup](limits.md#storage-and-retention) changes the working database. Earlier backups still contain the releases, revisions and form responses present when you made them. Verify a separate restore before confirming cleanup and make a fresh backup afterwards.

To roll back, stop the candidate and restore the **pre-upgrade** snapshots to fresh directories using the original installation. Put each original key beside its matching database. Check the restored sites with the original application before returning traffic to them. Changes made after the snapshots will be absent. Keep the newer data separately if you need to recover those changes.

## Directory format

Version 1 contains `manifest.json`, `plinth.sqlite`, `uploads/`, `extensions/plugins/` and `extensions/themes/`. The manifest records the format, version, UTC creation time and each payload file's relative path, size and SHA-256 checksum. The backup format version is independent of the database schema version. The database is self-contained. No SQLite journal sidecars are required. Keep the snapshot unchanged and run the CMS against a restored copy.
