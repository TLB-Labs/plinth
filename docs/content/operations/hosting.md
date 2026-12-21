# Hosting and storage

## Local setup

Plinth binds to `127.0.0.1`. Start one server per data directory. The default editor is [http://127.0.0.1:4090/admin](http://127.0.0.1:4090/admin). Choose one hostname and use it consistently for sign-in and editing.

| Environment variable | Effect |
| --- | --- |
| `PORT` | Local HTTP port, default 4090 |
| `PLINTH_DATA` | Site directory, default `data/` in the project root |
| `PLINTH_PASSWORD` | Optional initial HTTP Basic password for the username `admin`. The first owner account supersedes this credential. |
| `PLINTH_ORIGIN` | Exact public HTTPS origin for the primary site behind a local reverse proxy. Requires an existing owner. |
| `PLINTH_TRUSTED_PROXY=loopback` | Optional [visitor address handling](#visitor-addresses-behind-a-proxy) for one local proxy. Requires `PLINTH_ORIGIN`. Leave unset by default. |
| `PLINTH_PINGBACK_ORIGINS` | Optional comma-separated list of approved HTTPS peers on the primary site. [Pingbacks](../publishing/discussion.md#pingbacks-between-approved-blogs) also require publication of the relevant Discussion options. |
| `PLINTH_TRACKBACK_ORIGINS` | Optional comma-separated list of HTTPS recipients for [manual Trackbacks](../publishing/discussion.md#send-a-trackback) by administrators on the primary site. Leave unset to disable sending. |
| `PLINTH_NETWORK_ORIGINS` | Optional list of approved child sites such as `studio=https://atelier.example,press=https://press.example`. Requires `PLINTH_ORIGIN`. See [site network](../admin/network.md). |
| `PLINTH_SAFE_MODE=1` | Skip project and included plugin modules for [diagnosis and reviewed removal](troubleshooting.md#when-safe-mode-helps). Publishing is disabled. Releases requiring those modules return HTTP 503. |
| `PLINTH_MAIL_FROM` | Authorized sender for optional [transactional email](../admin/mail.md) on the hosted primary site. Choose one delivery method below. |
| `PLINTH_SMTP_HOST`, `PLINTH_SMTP_USER`, `PLINTH_SMTP_PASSWORD` | [Authenticated SMTP](../admin/mail.md#authenticated-smtp). Keep the credentials in the service's protected environment. |
| `PLINTH_SMTP_SECURITY`, `PLINTH_SMTP_PORT` | Optional SMTP mode and port. Defaults are `tls` on 465 or `starttls` on 587. |
| `PLINTH_SENDMAIL_PATH` | Absolute path to a [local mail program](../admin/mail.md#local-sendmail) when using sendmail. |
| `PLINTH_TURNSTILE_SITE_KEY`, `PLINTH_TURNSTILE_SECRET` | Optional [Turnstile verification for Forms](../plugins/forms.md#add-an-external-check). |
| `PLINTH_RECAPTCHA_SITE_KEY`, `PLINTH_RECAPTCHA_SECRET` | Optional reCAPTCHA v2 checkbox verification for Forms. |
| `PLINTH_HCAPTCHA_SITE_KEY`, `PLINTH_HCAPTCHA_SECRET` | Optional hCaptcha verification for Forms. |

Use a dedicated, unprivileged service account. Point `PLINTH_DATA` at an absolute path on persistent local storage outside the deployment directory and any static file server. Restrict the directory to the service account, for example with mode `0700` on Linux. The service needs write access there. Check [data permissions](health.md#data-permissions) on existing sites after an upgrade. Keep application code, plugins and themes read-only for that account.

The directory contains `plinth.sqlite`, SQLite write-ahead log files and `uploads/`. If anyone uses two-step sign-in, protect and [back up the site’s authenticator key](backup.md#authenticator-key) separately. The [site network](../admin/network.md) stores additional sites under `sites/`. Each site needs its own [backup](backup.md). Monitor available space for uploads, generated image sizes, database growth and backups.

Check [readiness](health.md#traffic-checks) and request a known published page after starting the service. From v0.5.0, the server and backup commands handle linked entry scripts. On v0.4.0, a linked server script can exit successfully without starting a listener. This includes some package managers’ linked `node_modules/plinth-cms` layouts. Use a physical runtime installation on that release and verify [backup and restore](backup.md#create-a-snapshot) separately. A working development server alone cannot confirm those commands ran.

## An HTTPS origin

1. Start locally on a trusted machine with no `PLINTH_ORIGIN`. Until you create the primary owner in **People**, anyone who can reach the local editor can administer it unless you set `PLINTH_PASSWORD`. Keep the proxy offline during setup. Verify sign-out and sign-in, remove the initial password from the environment and keep a tested backup and a way to run the [local recovery command](../admin/accounts.md#password-recovery).
2. In **Settings → General**, leave **Public URL** empty to use the server origin or set the exact final public origin. Publish the site. Stop the local server before starting another process on the same data.
3. Configure an HTTPS reverse proxy on the same machine to forward requests to the local port. Forward the original Host, path, query and Origin headers. Limit accepted public hosts to the configured name. Send upload requests, byte ranges and conditional headers through unchanged. Match proxy body limits to the [media limits](../publishing/media.md) you want to support.
4. Start Plinth with a bare HTTPS origin. Substitute a hostname and data directory you control.

```sh
PLINTH_DATA=/srv/plinth/studio PLINTH_ORIGIN=https://studio.example PORT=4090 npm start
```

The server checks the exact Host, including a nonstandard port. It uses the configured origin when checking editor requests, creating sign-in cookies and building links. Origin values with paths or a trailing slash are rejected. Requests to the listener's local hostname are also rejected in this mode. Hosted networks are off by default. To enable one, [configure distinct HTTPS origins](../admin/network.md#host-an-https-network) and proxy each approved hostname to the same listener. Keep caches separate by host.

Do not cache the editor, API, sign-in, private pages or password responses at the proxy. Retain Cache-Control, Vary and Set-Cookie headers. Plinth does not terminate TLS, configure DNS, provision certificates or manage the server process. Review access controls, resource limits, backups and the installed extensions before exposing a site. The included HTTP tests simulate the proxy boundary. They do not validate an external hosting environment.

For [Forms spam protection](../plugins/forms.md#protect-the-inbox), local checks require no keys. Keep any provider secret in protected service settings. Each provider has one key pair per running process. For a [network](../admin/network.md), register every participating hostname or run separate processes for independent credentials. Restart Plinth and test the published form. Check the provider’s script and frame requirements at the proxy and allow outgoing verification requests over HTTPS.

Treat [Google Tag Manager publishing rights](../admin/consent.md#connect-google-tag-manager) as administrative trust. A tag on a public page can make requests using an administrator’s signed-in session. Leave the container off if independent publishers lack that trust. Review third-party requests and any Content Security Policy at your proxy. Keep live containers out of rehearsals and staging copies, including copies restored from a database backup. Review your proxy logs separately from Plinth's [page counts](../admin/page-counts.md).

## Contain a failed withdrawal

**Assume the previous version is still public if withdrawal fails.** Readiness can stay green while Plinth serves an earlier release. Rehearse these steps with harmless sample content on a disposable deployment. Before relying on them, verify the controls on your own hosting infrastructure.

1. Block public traffic for the affected hostname at the proxy or hosting provider, including any direct origin route. Keep a private, authenticated route for recovery that preserves the configured host and HTTPS origin. Test both routes. Safe mode disables publishing and can affect every site in the process. It cannot contain public files or cached copies.
2. Block the affected uploads, generated sizes and separately hosted files at their serving locations. Purge proxy and CDN caches, including alternate URLs and feeds. Verify the block from outside the private route.
3. Repair the [failing plugin](troubleshooting.md#restore-the-plugin) and restart after module changes. If recovery requires a [database restore](backup.md#restore-to-a-new-location), keep the restored instance isolated from public traffic from its first startup. Review the restored release and pending draft for withdrawn or scheduled material. Publish only the reviewed changes needed to withdraw it.
4. Through the private route, check as a signed-out visitor. Test the page, previous addresses, listings, site search, feeds, public REST responses and direct file URLs. Check readiness and a page that should remain public. Keep access blocked if the result is uncertain. Once verified, reopen traffic and repeat the public checks through the cache.

## Visitor addresses behind a proxy

By default Plinth uses the address of the direct connection. On a hosted site that is usually the proxy, so all visitors share each per-address limit. The editor, guest comments, [Forms](../plugins/forms.md#protect-the-inbox) and incoming references have separate limits. From v0.6.0, limits count a public IPv4 address or the first 64 bits of an IPv6 address as one source network. IPv4 addresses presented in IPv6 form share the IPv4 allowance. People on one office network may share an allowance even with the setting below.

Comments, form submissions, incoming trackbacks and incoming pingbacks each allow at most 120 attempts per site in a rolling minute. After the first 96, that service accepts attempts only from sources it has yet to see in the window. Each source gets at most ten. Comments from signed-in visitors count by account. A separate network can still hit a site or account limit. See [Forms limits](../plugins/forms.md#limits) for the additional local collection rules.

In v0.2.1 and later, enable `PLINTH_TRUSTED_PROXY=loopback` only when a proxy you control is the sole way clients can reach Plinth. Keep the listener private. Any other process that can reach it over loopback could supply an address too. The proxy must **replace** any incoming `X-Real-IP` with exactly one verified IPv4 or IPv6 address on every route and hostname.

For one [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#headers) accepting visitors directly, set the upstream header from the [remote host](https://caddyserver.com/docs/caddyfile/concepts#placeholders).

```text
studio.example {
    reverse_proxy 127.0.0.1:4090 {
        header_up X-Real-IP {remote_host}
    }
}
```

After configuring the proxy, start the site with the existing owner and HTTPS origin.

```sh
PLINTH_DATA=/srv/plinth/studio PLINTH_ORIGIN=https://studio.example PLINTH_TRUSTED_PROXY=loopback PORT=4090 npm start
```

Plinth accepts that header only from a loopback peer on the hosted listener. A missing, repeated or invalid value falls back to the connection address. Plinth ignores `Forwarded` and `X-Forwarded-For` for these limits. Host and Origin checks stay in force. With another upstream service such as a CDN, this example sees that service’s address. Leave the setting off until your proxy independently verifies the visitor address. See [MDN’s guidance on forwarded addresses](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Forwarded-For#security_and_privacy_concerns).

Rehearse on a disposable copy. Use two source networks and confirm that the proxy overwrites a client-supplied header. Test a per-network limit with separate accounts while staying below shared limits. A different address can still be blocked by a limit on the same account or a site-wide submission limit. Apply traffic limits at the proxy as well. Plinth keeps its request counters in memory and resets them on restart.

## Updates

**Upgrading to v0.7.0.** Ask editors to save and close their tabs. Back up the database, uploads and project files for every site, then [restore each snapshot privately](backup.md#upgrade-and-roll-back). Version 0.7.0 keeps schema 2 and Plugin API 1. Restart the runtime and check a live page that uses plugin styles. Allow the new versioned CSS files through your proxy. Keep the previous project files and matching snapshots together for rollback. Earlier runtimes lack the new sharing image setting and Studio Events helpers.

Check [visitor addresses](#visitor-addresses-behind-a-proxy), a shared-network sign-in and [Forms](../plugins/forms.md#review-and-remove-responses) before resuming traffic. Recheck existing [navigation links](../design/navigation.md). New Forma Studio sites use entry links by default.

**Upgrading from before v0.5.0.** Update REST clients to review and confirm both [whole-site publication](../developers/api.md#review-and-publish-a-site) and [draft replacement](../developers/api.md#review-and-replace-a-draft). Version-only requests receive a conflict. Single-entry publication stays available. An older editor cannot save through the new draft endpoint. Download unsaved work before reloading it.

**Upgrading from before v0.4.0.** Review [API 1 and plugin IDs](../developers/plugin-api.md#upgrade-and-recover) before starting the new runtime. Check for local modules beginning with `Plinth` in any letter case, unsupported `apiVersion` declarations and invalid field definitions or route permissions. Migrate conflicting blocks and settings on a copy while the previous release still runs. Check any tools that install older JSON packages through [REST](../developers/api.md). A REST PATCH replacing a JSON plugin or theme with an older version requires `allowDowngrade: true`. Draft replacement has its own review. Check older package IDs and versions there and compare the installed project files before publishing.

### Protect shared drafts

Keep automated replacement jobs paused until they show a current review, check it against an approved change and stop on conflicts. Identify the account that issued each [application password](../admin/accounts.md) and the named client using it. Clients inherit the issuer’s permissions. An account ID alone may cover several clients. Keep credentials, request bodies and draft content out of incident reports.

Before restoring a published version or recovery copy, or choosing **Replace entire draft**, save local edits, pause other writers, reconcile their work and verify a [current backup](backup.md). Plinth saves a [private recovery copy](../publishing/revisions.md#recover-a-saved-draft) in the same transaction. Budget for each whole draft and decide [how many to keep](limits.md#storage-and-retention). The next full publication can bring withdrawn items back to pages and feeds. Review what will become public immediately and later, including schedules, private entries and unrelated edits.

### Prepare the installation

**Upgrading from v0.2.x or earlier.** Move publishing clients to the [Plinth API](../developers/api.md) before switching. The former WordPress REST and XML-RPC publishing routes, file converters and export options have been removed. Existing pages, patterns, themes and uploads stay in place. Native [draft JSON](transfer.md) still works. Test custom CSS that targeted `main.site` or direct children of the site wrapper against the [updated landmarks](../design/navigation.md#placement-and-interaction). Check scripts that relied on globally unique slugs. Use entry IDs or complete paths.

Version 0.5.0 and later [migrate each database](backup.md#upgrade-and-roll-back) from schema 0 or 1 to schema 2. Keep the matching pre-upgrade snapshots, project files and authenticator keys for rollback. Never start an older runtime against the migrated database. Before first startup, check each project plugin and companion against the working installation. Earlier releases did not record required companions or validators. Plinth can only detect their later disappearance once it has seen them.

[Proxy trust](#visitor-addresses-behind-a-proxy) stays off until enabled. Review [storage permissions](health.md#data-permissions), [draft transfer warnings](transfer.md#plinth-json) and [missing originals](backup.md#repair-missing-originals) before switching traffic.

Startup can change SQLite tables and rebuilds the published cache. Keep the previous application, lockfile, runtime version, environment and operator extensions together until the new installation is verified.

For an [installer-created project](../developers/site-project.md), copy the project files into a separate directory. Choose a version from [GitHub releases](https://github.com/TLB-Labs/plinth/releases). In the project copy, update the runtime URL and lockfile with the following command, replacing `v0.7.0` with the target tag once its downloads are available.

```sh
npm install --save-exact https://github.com/TLB-Labs/plinth/releases/download/v0.7.0/plinth-cms.tgz
npm run typecheck
```

To install a [checksum-verified runtime](../start/quickstart.md#check-a-release-download), put the checked `plinth-cms.tgz` in the project copy and use `npm install --save-exact ./plinth-cms.tgz` in place of the URL command. Keep that archive with the project for future installs from the lockfile.

When upgrading from v0.1.1, check for custom plugins named `PlinthForms`, `PlinthCalculator`, `PlinthCharts`, `PlinthMaps` or `PlinthMotion`. The [included plugins](../developers/extensions.md#included-plugins) use those IDs. Resolve any name conflict and check existing block references on the copy before starting the new runtime. The five plugins, page counts and cookie banner start off. Before enabling [two-step sign-in](../admin/accounts.md#two-step-sign-in), plan a separate backup for the [authenticator key](backup.md#authenticator-key).

Review the manifest and lockfile changes together. Build any Tailwind output again with `npm run build:css`. Keep both project versions until you have completed the rehearsal. For a CMS source checkout, prepare a separate checkout of the release with its own lockfile and the matching operator files.

1. **Rehearse on a copy.** [Back up and restore](backup.md) to a fresh data directory. Prepare the proposed application version in a separate project directory. Use `npm ci` with its matching lockfile. Start it on a different local port with `PLINTH_DATA` pointing at the restored copy. Leave hosted settings and production integrations disconnected.
2. **Check the result.** [Check readiness](health.md#traffic-checks) and [compare plugin files, settings and rendered content](troubleshooting.md#a-plugin-prevents-startup) with the prior version. Stop if a required block disappears, even on a page that returns HTTP 200. Verify owner sign-in, a newer unpublished draft, Forms responses, original uploads and [Site health](health.md). Before republishing, check plugin pages for unwanted field values in descriptions, listings, feeds, search and public REST content. An authored description alone covers only some of these surfaces. Save a draft on the rehearsal copy and restart to confirm it persists. Check each child site as well. Stop the rehearsal process. Verify rollback with the old project, a separate restore of the original backup and its matching keys.
3. **Switch over.** Pause public traffic, writes and inbound delivery. Stop the old server and take a final backup of each site. Verify the backups by restoring to new directories. Keep those copies separate from the rehearsal. Start the tested application with the original data and production configuration. Repeat the checks before reopening traffic.

## Rollback

If a check fails, keep traffic paused and stop the new server. Preserve its data for investigation. Use the previous project with its matching dependencies and configuration. Point `PLINTH_DATA` at a clean restore of the final pre-upgrade backup. Even with the same schema, older versions can reject newer content such as [matching slugs under different parents](backup.md#upgrade-and-roll-back).

Verify the restored site and each child site before resuming traffic. Only use versions that enforce all sign-in protections required by those sites. Versions up to v0.1.1 predate two-step sign-in. A restore revokes sessions and application passwords. Reissue integration credentials and review the [other recovery steps](backup.md#restore-to-a-new-location). If traffic has already resumed, identify new content, uploads, accounts, comments and privacy changes before switching back. A restore does not merge later writes.
