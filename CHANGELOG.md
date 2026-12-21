# Plinth changes

## v0.7.0

### Upgrade and rollback

- Database schema 2 and Plugin API 1 stay in place. [Close editor tabs, back up every site and test a private restore](docs/content/operations/hosting.md#updates). Keep the old runtime, project files, keys and matching snapshots for rollback. Studio Events and the new sharing image setting require v0.7.0 or newer.
- After restarting, check a published page with plugin blocks and make sure your proxy serves the versioned stylesheets. Sites upgrading from before v0.5.0 should also follow the database and publishing client instructions below.

### Editing and moderation

- The [builder](docs/content/editor/responsive.md) opens in Mobile, Tablet or Desktop to match the browser width. It keeps manual changes on rotation. Touch users can finish inline text with **Done**.
- [Search and filter comments](docs/content/publishing/discussion.md#review-a-busy-queue) by author, entry and status. Review up to 200 matches across pages before confirming. Changed items stop the batch and new arrivals stay outside it. Permanent deletion is limited to Trash. Readers get a translated receipt for comments awaiting review.
- Deactivated writers keep their bylines and appear in author filters. Editors can preserve an existing credit or assign an active writer.
- The CSS editor explains unsupported `@import` rules and points to their location. Dashboard permission errors return an accessible 403 page with a way back. API errors retain their JSON format.

### Published sites and storage

- On narrow screens the map lists all stops in the page. The editor keeps its keyboard-accessible scrolling list.
- Pages can inherit a default social sharing image and alternative text. Search metadata distinguishes archive pages, skips empty descriptions and omits canonical and social URLs on missing pages.
- Browsers can reuse versioned stylesheets for visible plugin blocks across pages. Page-specific styles go in the document head. Static exports and previews keep self-contained styles where needed.
- At startup Plinth removes [temporary uploads](docs/content/operations/health.md#temporary-uploads) whose writer has exited. Site health reports older or uncertain files for manual inspection. A new regression test verifies that a failed benchmark cleans up its temporary site.

### Plugins and workshops

- [Build a workshop poll with Studio Events](docs/content/developers/plugin-api.md#build-a-workshop-poll) in a native CSS or Tailwind project. Plugin API 1 adds optional public entry links and dates, scoped reads in server callbacks, safe route errors, media helpers and validation against choices in a published block. Existing public entry results retain their default shape.
- The workshops include practice with responsive editing, comment review, sharing images, plugin styles and upload checks.
- Alice now narrates all [workshop videos](docs/content/tutorials/practice-site.md). Eleven chapters and three lines in *Take bakery enquiries* have new audio. The captions and transcript links follow the updated timing.

## v0.6.0

### Upgrade and rollback

- This release stays on database schema 2 and Plugin API 1. [Save and close old tabs, back up each site and test a separate restore](docs/content/operations/hosting.md#updates). Keep the previous runtime, project, authenticator keys and matching snapshots for rollback. Upgrading from before v0.5.0 also requires the database and client changes below.
- Existing saved menus keep their stored links. Use **Add entry** for automatic visibility checks. Check authored links and cached redirects before [reusing a path](docs/content/publishing/publishing.md#reuse-an-old-address).
- Review [proxy settings](docs/content/operations/hosting.md#visitor-addresses-behind-a-proxy) and [Forms contact instructions](docs/content/plugins/forms.md#review-and-remove-responses). IPv6 addresses in one /64 share a source limit. Temporary limits are per running process. A full inbox still rejects submissions without deleting accepted answers.

### Operations

- Signed-in password checks and two-step account changes have separate attempt limits from public sign-in. Password work and waiting time are bounded. Comments, incoming references and Forms have separate allowances, with capacity reserved for new sources. Additional limits protect the last spaces in a locally checked Forms inbox.
- A failed scheduled refresh serves a translated maintenance page when a safe release is unavailable. Administrators can [retry the committed release](docs/content/operations/troubleshooting.md#retry-a-failed-live-release). Replacing a plugin file still requires a restart. Check readiness and affected pages before reopening traffic.
- [Review project plugin use](docs/content/developers/extensions.md#retire-a-project-plugin) in the draft and release before retirement. Move dependent content first. Empty settings for an inactive, absent plugin no longer freeze unrelated saves. Existing responses, options and history are retained.
- Backups copy one SQLite snapshot and stop on a sampled time or log growth limit. Site health checks all indexed originals, reports draft bytes and tracks release growth. Cleanup identifies the proposed records. A size refusal distinguishes the request from the complete draft.

### Editing and visitor experience

- Move layers into and out of containers with the keyboard or menu, keep focus on the moved layer and undo the change. Save status remains visible at phone widths. Dashboard forms warn about discarded changes, and common actions return focus after redraw.
- New starter menus follow their entries. Check public child paths, link reuse and address conflicts before publishing. Move children before deleting a parent. When restoring a revision you can keep the current slug and parent. Scheduled lists show time and zone. Media choices show full paths.
- Preserve lists, bold and italic when pasting supported Word and Google Docs content. Correct broken Forms conditions in the inspector. Rejected visitor submissions keep answers and focus the error. Starter headings, scrolling equations and keyboard charts work across the native and Tailwind themes.

### Handbook and workshops

- Search for common operator tasks, scroll long examples with the keyboard and follow the [static hosting instructions](docs/content/start/quickstart.md#choose-the-matching-handbook) for interactive previews. Older recordings have targeted caption and overlay corrections.
- Practise [keyboard nesting](docs/content/tutorials/romy-park.md#nest-a-layer-with-the-keyboard), [form repair](docs/content/tutorials/morrow.md#repair-the-bakery-form), [storage review](docs/content/tutorials/morrow.md#check-the-bakerys-storage) and [giving two Team pages different addresses](docs/content/tutorials/practice-site.md#give-two-team-pages-different-addresses). The [v0.6.0 handbook](https://github.com/TLB-Labs/plinth/blob/v0.6.0/docs/README.md#temporary-workshop-narration) lists the temporary voices in that download.

## v0.5.0

### Upgrade and rollback

- **Back up before starting.** [Rehearse a restore](docs/content/operations/backup.md#upgrade-and-roll-back) for every site, including network children. Startup migrates schema 0 or 1 to schema 2. For rollback, restore the pre-upgrade snapshots into new directories with their original project, runtime and keys. Keep newer data separate and reconcile later writes.
- **Update clients.** Save work and close editor tabs before upgrading. Reload stale editors after preserving local edits. REST clients must [review whole-site publication](docs/content/developers/api.md#review-and-publish-a-site) and [review release restores](docs/content/developers/api.md#review-and-replace-a-draft) before confirming. Version-only requests return 409. Single-entry publication keeps its existing scope.
- **Review public copy.** Plinth no longer uses raw plugin block values to build public text such as automatic descriptions, feeds, search or REST excerpts. Check summaries that depended on them and write public descriptions where needed.

### Publishing and recovery

- Check titles, paths, access changes, schedules, edits to live pages and shared design changes before a site release. [Practise catching a private page](docs/content/tutorials/practice-site.md#review-a-site-before-publishing) before it goes public.
- Administrators can compare a release, a recovery copy or a Plinth JSON replacement against the saved draft. The review includes unpublished work, shared changes and package downgrades. Restoring or replacing saves the displaced draft in the same transaction. The live site stays unchanged. [Recover a heading](docs/content/tutorials/practice-site.md#recover-a-saved-draft) after a reload.
- [Review storage and retention](docs/content/operations/limits.md#storage-and-retention). Recovery copies stay private, protect referenced media and fonts, and remain in the database and subsequent backups until an administrator explicitly removes them. Copies do not include uploaded files or unsaved browser changes.

### Editing and operation

- Text editing respects printable keyboard input and the builder keeps controls visible in forced colours. Publication diagnostics distinguish a failed release from an unconfirmed response. [Check the live site](docs/content/operations/troubleshooting.md#publication-failed-or-was-not-confirmed) after a failed withdrawal.
- Server and backup commands work through linked entry scripts. The [hosting guide](docs/content/operations/hosting.md) covers emergency containment and recovery on a private copy.

## v0.4.0

### Plugin compatibility

- **Before upgrading**, check local plugin IDs and their saved references. The `Plinth` prefix is reserved for included plugins regardless of letter case. Previously installed JSON plugins using the prefix can be updated and restored. New installs require a different ID. [Rehearse on a restored copy](docs/content/operations/hosting.md#updates).
- The browser module, server companion and JSON manifests accept `apiVersion: 1`. Omitted declarations default to API 1. Unsupported versions are diagnosed, and publishing with a required broken module is blocked. Check [recovery instructions](docs/content/operations/troubleshooting.md#restore-the-plugin).
- TypeScript and runtime checks now cover field controls, view tags, route methods and permissions. [REST downgrades](docs/content/developers/api.md) of JSON plugins and themes require `allowDowngrade: true`. The dashboard keeps its explicit confirmation.

### Build a project plugin

- [Use the public package](docs/content/developers/plugin-api.md) to read eligible entries and named fields, validate controls and parse repeating rows. The standalone handbook includes the complete StudioChart project example with no private framework imports. [Build a chart from two Tide Table stories](docs/content/tutorials/tide-table.md#chart-a-public-field-with-a-project-plugin) in the new video chapter. [Theme variables and selectors](docs/content/developers/theme-api.md) work with native CSS and Tailwind.
- The archive tests install the chart in both starters and verify preserved settings, published values and recovery from missing or incompatible files. For rollback keep the old runtime, matching project files, lockfile, backup and keys. The database remains on schema 1. [Rollback guide](docs/content/operations/hosting.md#rollback).

## v0.3.0

### Before upgrading

- **Publishing clients and file formats.** WordPress XML, block themes and pattern converters, WordPress exports, `/wp-json` and `/xmlrpc.php` have been removed. Connect clients through [Plinth REST](docs/content/developers/api.md) with application passwords. Existing content and unambiguous numeric links remain usable. [Plinth draft JSON](docs/content/operations/transfer.md), theme and pattern JSON, HTML paste, feeds, link notifications and backups remain available.
- **Custom CSS.** The public `.site` wrapper now contains a main landmark, with headers and footers outside the main content. Review [direct-child selectors and `main.site`](docs/content/design/navigation.md#placement-and-interaction). Test keyboard focus with the cookie banner open.
- **Page addresses.** Pages in different branches can share a slug. Use full paths or IDs in integrations. Try [two Team pages](docs/content/publishing/publishing.md#create-two-team-pages), including a move, a rename and a redirect.

### Editing, performance and operations

- **Layers.** Search for a nested block, edit with F2, reorder it, undo, save and publish from the keyboard. Follow the [Romy Park walkthrough](docs/content/tutorials/romy-park.md#practice-a-keyboard-edit).
- **Visitors.** A skip link and landmarks support keyboard navigation. Image candidates reflect the layout. [Eight workshop measurements](docs/content/operations/performance.md#workshop-images) cover two sites, two viewport sizes and two display densities.
- **Storage.** Administrators can [preview and approve a one-time cleanup](docs/content/operations/limits.md#storage-and-retention) of older releases, revisions and form responses. The current release and draft stay intact. [Try the cleanup on Morrow Bakehouse](docs/content/tutorials/morrow.md#review-storage-and-keep-recent-responses). Media shows the records preventing permanent deletion. Verified privacy requests flag possible inbox matches for manual review without including answers or deleting them.

### Upgrade and rollback

Schema 1 remains current. [Rehearse on a restored copy](docs/content/operations/hosting.md#updates) with the previous project, uploads and authenticator key available. Check published pages and all integrations. [Roll back](docs/content/operations/hosting.md#rollback) with the matching previous application and pre-upgrade snapshots. Reconcile changes since the backup before reopening traffic. Cleanup is opt-in and cannot be undone in the editor.

## v0.2.2

- **Database upgrades.** Plinth upgrades unversioned v0.2.0 and v0.2.1 databases to schema 1 in a transaction. Each network site has its own version. Startup, password resets and backup tools check for unsupported versions. [Back up each site and its separate authenticator key](docs/content/operations/backup.md#upgrade-and-roll-back) before switching.
- **Plugin recovery.** A missing module, duplicate ID, bad import or broken browser build no longer stops unrelated sites from starting. When Plinth cannot rebuild a required release it returns HTTP 503. Administrators can still sign in, check **Plugins**, download the draft and [restore the files or review removal in safe mode](docs/content/operations/troubleshooting.md#when-safe-mode-helps). A failed replacement leaves the saved draft and published version intact.
- **Availability.** Use [`/api/live` and `/api/ready`](docs/content/operations/health.md#traffic-checks) to distinguish a running process from a site ready for visitors. A failed refresh can reuse valid pages until their next scheduled change. A profile or access change invalidates the old output immediately if the rebuild fails.
- **Forms.** Administrators can [export the shared inbox as JSON](docs/content/plugins/forms.md#review-and-remove-responses). The dashboard warns at 90 of 100 responses. With owner notifications enabled, a separate capacity alert can also be sent by email. At 100, the visitor sees that the response was not saved and can follow your published contact instructions. The [Morrow workshop](docs/content/tutorials/morrow.md#take-bakery-enquiries) demonstrates the new controls.

### Upgrade and rollback

Keep the previous project, operator files, lockfile, configuration, site backups and authenticator keys together. [Rehearse on a restored copy](docs/content/operations/hosting.md#updates). Compare plugin files with the working project before the first start. Earlier databases did not record which server companions or validators were present. Confirm the rendered pages, sign-in, inbox, draft and readiness for each host.

For [rollback](docs/content/operations/hosting.md#rollback), stop writes and restore the pre-upgrade snapshots and keys into separate directories with the original application. Older releases cannot recognise the new version guard. Reconcile any intervening changes, including form responses, before reopening traffic.

## v0.2.1

- **Access.** Sign-in and two-step checks have separate account and source limits. Password hashing has a fixed concurrency limit. Protected pages have their own checks. [Trusted proxy support](docs/content/operations/hosting.md#visitor-addresses-behind-a-proxy) is off by default. Configure the proxy to replace `X-Real-IP` before enabling it.
- **WordPress imports.** Ambiguous slugs, source IDs and URLs now block a WXR merge before the media step. Review affected children and links. Existing imports are unchanged. Check earlier results against the original export before publishing.
- **Backups and storage.** Failed backups identify [missing originals](docs/content/operations/backup.md#repair-missing-originals). Media can remove an absent file’s record only after it is trashed and unreferenced. New SQLite files are private on POSIX systems. [Site health](docs/content/operations/health.md#data-permissions) flags broad permissions on existing installations.
- **Keyboard access.** Shared builder dialogs use their visible heading as their accessible name. Forms submit buttons have a two-colour focus indicator on native and Tailwind sites.
- **Operations.** The handbook identifies its edition and documents [plugin recovery](docs/content/operations/troubleshooting.md#a-plugin-prevents-startup), [Tag Manager publishing rights](docs/content/admin/consent.md#connect-google-tag-manager) and [private security reporting](SECURITY.md).

### Upgrade and rollback

This patch introduces no database schema change from v0.2.0. Keep the previous project, exact dependency versions, configuration, operator extensions and authenticator keys. Take a verified backup of each site. [Rehearse the upgrade](docs/content/operations/hosting.md#updates) with a separate project and restored data. Check the actual rendered blocks, plugin settings and unpublished draft before switching traffic.

If a required component fails, keep the existing deployment in service. To [roll back](docs/content/operations/hosting.md#rollback) after a switch, stop writes, preserve the failed installation and use the previous project with a fresh restore of its matching pre-upgrade backup and keys. Reconcile any later writes before reopening traffic.

See [earlier releases](https://github.com/TLB-Labs/plinth/releases) for prior versions.
