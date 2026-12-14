# Site network

Start Plinth as usual. Create a primary owner in [People](accounts.md), then open **Network** at `/admin/network`. Only this owner’s browser session can manage the network. Other administrators, application passwords and the local editor before owner setup cannot use it.

The dashboard follows the site and user management model in [WordPress Network Admin](https://developer.wordpress.org/advanced-administration/multisite/admin/). Plinth keeps a separate set of accounts on each site. Creating the same person on two sites gives them two independent memberships.

Check [readiness](../operations/health.md#traffic-checks) on each site’s own address after an update. A site that cannot rebuild its published pages can return HTTP 503 while another site on the same server remains available. Open **Plugins** on the affected site to [review the failure](../operations/troubleshooting.md#a-plugin-prevents-startup). Safe mode affects the whole process. Rehearse recovery on a separate copy.

## Create a site

1. Choose **Create site**. Enter a site name and a permanent local address, or choose an approved address on a hosted network. Site keys use up to 63 lowercase letters, digits and single hyphens, starting and ending with a letter or digit.
2. Enter the site owner’s display name, email and a unique password of 15–256 characters. Give the owner those credentials privately. Plinth sends no email. The owner can change their password in **People → My profile**.
3. Choose **Dashboard** to sign in on the new site. The new site starts with the Forma Studio pages, post and images, even if the primary site started blank. Replace or remove the sample content before publishing.

Locally, a site called `studio` on port 4090 opens at `http://studio.localhost:4090`. Plinth uses the existing loopback listener and the current primary port. Use a browser that resolves `*.localhost` to loopback. No DNS, hosts file or additional port setup is needed.

## Host an HTTPS network

Follow the [HTTPS setup](../operations/hosting.md) for the primary site first, including local owner creation. Configure the reverse proxy and certificates for each exact public address. Supply the primary origin and a comma-separated list of child keys and origins to the same Plinth process. For example, use the following environment values.

```sh
PLINTH_ORIGIN=https://home.example
PLINTH_NETWORK_ORIGINS=studio=https://atelier.example:8443,press=https://press.example
```

Use distinct lowercase DNS hostnames, including for the primary site. [Cookies are shared across ports on a host](https://www.rfc-editor.org/rfc/rfc6265#section-8.5). Plinth sets Secure, host-only sign-in and page-unlock cookies on HTTPS sites. Omit the default `:443` in configuration and proxy headers. Include any other port exactly. Paths, trailing slashes, wildcards, IP addresses, localhost, duplicate keys or hosts and spaces are rejected at startup.

Forward one canonical Host header, the original Origin, path and query. Plinth ignores forwarded host overrides. The optional [trusted proxy setting](../operations/hosting.md#visitor-addresses-behind-a-proxy) applies to every mapped site. Overwrite `X-Real-IP` on every hostname if you enable it. Keep proxy caches separate by host and follow the [cache restrictions](../operations/hosting.md). Check each site's **Settings → General → Public URL** before publishing. An empty value uses its configured origin.

Only registered sites with a matching owner and storage can serve requests. An approved address alone does not create a site or allow public setup. The primary owner creates each new site from **Network**. Existing sites keep their original keys and owners. Hosted [transactional email](mail.md) applies only to the primary site. Child administrators share invitations and password reset links privately.

Plinth reads the mapping at startup. Remove a key and restart to take that site offline. It appears as **Unmapped** while other addresses remain configured. Restore the key and restart to reactivate it. A suspended site also needs **Restore**. Removing the entire mapping while keeping `PLINTH_ORIGIN` disables the hosted network. Changing the mapping preserves all stored credentials and sessions. Revoke outstanding credentials as needed before reassigning a hostname.

## Manage access

**Members** shows display names, short account identifiers, roles and status. Select **Edit access** to change an editor, author, contributor or subscriber’s role, or deactivate and reactivate the membership. Changing access revokes the affected account’s browser sessions, application passwords and outstanding account links on that site. Their work is preserved. If another administrator changes the role or status first, refresh the list before trying again.

### Invite a member

1. On an active site, open **Members → Invite member**. Enter a display name and email address, then choose Subscriber, Contributor, Author or Editor. Subscriber is the default.
2. Select **Create private link**. Copy the link before closing the dialog and share it privately with the intended recipient. Plinth sends no email. The link uses the registered child address. A local `.localhost` link opens on the machine running Plinth.
3. The recipient has 24 hours to open the link, choose a password and sign in on that child site. The link works once. A membership on another site, even with the same email address, stays separate.

**Pending invitations** lists unexpired invitations for these four roles, including ones issued by the child site's administrators. The list shows the display name, masked address, role and expiration. Select **Revoke** and confirm to invalidate a link. If a link is lost, revoke it and create another. An existing invitation or account at that address blocks a new invitation from Network. Reopen **Members** to refresh the list after the recipient accepts.

Use **Open People** and sign in as an administrator on the child site to manage administrator invitations, password resets or direct account creation. Owner accounts are protected. The primary owner has no automatic sign-in or content access on child sites. Each site manages its own login, password recovery and registration settings.

Network invitations identify the issuing primary owner and are checked against the child site again on acceptance. Changing the primary owner's email or password invalidates outstanding network invitations. Child administrators' own invitations follow their normal [account rules](accounts.md). Suspended or unmapped sites cannot issue, accept or revoke network invitations. After reactivation, unexpired invitations can be used again if still valid.

**Suspend** blocks new requests to the site, including the publication, uploads, login, editor and APIs. Requests already in progress can finish, except for uploads that have yet to pass the final permissions check. **Restore** makes the site available again with its content and memberships intact. Unexpired sessions and application passwords remain valid unless separately revoked. Suspension cannot retract copies already downloaded or cached. There is no action for permanently deleting a site.

## Set media limits

Like [WordPress network upload settings](https://wordpress.org/documentation/article/network-admin-settings-screen/#upload-settings), these controls limit the space and file types available for uploads. Plinth lets the primary owner choose both settings separately for each child site.

1. In **Network**, open **Media limits** beside the site. The dialog shows the number of bytes used by its uploaded originals.
2. Enter a whole number of MiB (1 MiB is 1,048,576 bytes). Zero removes the storage limit.
3. Select at least one allowed category. The choices are images, audio, video, PDF documents, WebVTT text tracks and GLB models. Select all six to restore the default. Choose **Save limits**.

The media library, builder and Plinth REST API use the same checks, including for child administrators. The detected file content determines its category. Normal [file size and format limits](../publishing/media.md) still apply. Changes take effect without restarting the site. Lowering a limit leaves existing files and their URLs intact.

Usage includes files in Trash. Only permanent deletion frees their space. Starter files, generated image sizes, temporary files, fonts, the database and backups are outside this quota. Allow additional disk space for those files. The network stores these limits in the primary database, separate from child accounts and content.

## Storage and recovery

The primary database stores the network directory, registered owner IDs and suspension states. Each site has its own SQLite database and uploads in `<primary data directory>/sites/<key>/`. Drafts, recovery copies, revisions, releases, comments, accounts and credentials stay in that directory. All sites use the same trusted theme and plugin code installed in the running process. Each site chooses its own theme and active plugins. The process and operating system account are shared, so run only mutually trusted sites together.

Back up the primary directory and each child as **separate sites**. A primary backup contains the directory records only. To back up a child using the default primary data path, choose a new destination for each backup.

```sh
PLINTH_DATA=data/sites/studio npm run backup -- create /path/to/new-studio-backup
```

Restore the primary backup to a new directory, create its `sites` subdirectory and restore each matching child backup to the original key beneath it before starting Plinth. Keep the same site owner IDs. Save and restore the operator's origin mapping and proxy configuration separately. Restoring a backup clears sign-in sessions, application passwords and pending links. Restoring the primary backup also invalidates its network invitations on existing children because the signing key is excluded from backups. Issue fresh invitations after a restore. Do not replace data folders while the server is running.

An **Unavailable** site needs its original storage and registered owner restored. Plinth refuses to start a child with missing, linked or mismatched site storage. It does not open an unclaimed editor or overwrite a directory that already exists.
