# Back up and restore a Plinth site

Run these commands from the project directory with Node.js 24 or newer. Both commands require a **new directory name** under an existing parent. They refuse to overwrite an existing destination.

## Create a snapshot

```sh
node scripts/backup.ts create /path/to/backups/studio-2026-12-12
```

The source defaults to the project's `data/` directory. For another installation, set `PLINTH_DATA` on the create command.

```sh
PLINTH_DATA=/path/to/studio node scripts/backup.ts create /path/to/backups/studio-copy
```

The site can stay online. SQLite's online backup captures the committed database, including the current draft, releases, revisions, settings, accounts, password hashes, discussion, media metadata and any extensions stored in SQLite. The command copies original uploads listed in that snapshot, including Trash. Avoid permanently deleting uploads or changing installed extensions during the copy. If a referenced file disappears or has the wrong size, the command fails. Retry with a fresh destination.

Keep the entire directory together and copy it to secure storage. The snapshot contains personal data and private content. Files are owner-only on POSIX systems. The backup is **unencrypted**. SHA-256 checks detect accidental changes. They do not establish who created a backup. Restore only trusted snapshots.

## Restore to a new location

```sh
node scripts/backup.ts restore /path/to/backups/studio-2026-12-12 /path/to/studio-restored
```

The restore checks the directory inventory, file sizes, SHA-256 digests, SQLite integrity, credential revocation and media records. It rejects links, unlisted files, unsafe paths and missing uploads. Use only a completed restore directory. An interrupted command may leave an incomplete destination.

1. Use a matching Plinth installation with its dependencies and bundled starter images. Application code, environment variables and the Node.js runtime are separate.
2. Compare the saved `extensions/themes/*.css.txt` and `extensions/plugins/*.ts.txt` or `extensions/plugins/*.js.txt` with the destination installation. Restore leaves these files as inert reference copies. Review any missing or changed source before manually installing trusted files in the project's `themes/` or `plugins/` directories, removing the final `.txt` suffix. JavaScript plugins run on the server and in the editor.
3. Start a separate instance to verify the restored site.

   ```sh
   PLINTH_DATA=/path/to/studio-restored PORT=4091 node server.ts
   ```

4. Sign in with an account and password from the snapshot. Check the live site, draft, history, uploads and comments. Review the configured site URL and access permissions before switching over. Create new application passwords for integrations. The backup clears sessions, application passwords, invitations, recovery links and requests, and all outstanding privacy requests in the copy only. It leaves the original site signed in. [Automatic package updates](../developers/extensions.md#automatic-draft-updates) and [automatic feed refresh](../design/widgets.md#refresh-and-remove) are off on a restored site. Preserve the operator's optional `catalog.json` separately and review it before enabling updates again. Reissue any necessary requests and check whether an older backup reintroduced previously erased data.

A site without an owner account still needs its original access configuration, such as `PLINTH_PASSWORD`, or owner setup. Keep the original data directory available until you have verified the restore.

## Directory format

Version 1 contains `manifest.json`, `plinth.sqlite`, `uploads/`, `extensions/plugins/` and `extensions/themes/`. The manifest records the format, version, UTC creation time and each payload file's relative path, size and SHA-256 checksum. The database is self-contained. No SQLite journal sidecars are required. Keep the snapshot unchanged and run the CMS against a restored copy.
