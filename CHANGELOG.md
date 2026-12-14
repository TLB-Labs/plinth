# Plinth changes

## v0.2.1

- **Access.** Sign-in and two-step checks have separate account and source limits. Password hashing has a fixed concurrency limit. Protected pages have their own checks. [Trusted proxy support](docs/content/operations/hosting.md#visitor-addresses-behind-a-proxy) is off by default. Configure the proxy to replace `X-Real-IP` before enabling it.
- **WordPress imports.** Ambiguous slugs, source IDs and URLs now [block a WXR merge](docs/content/wordpress/transfer.md#wordpress-import-conflicts) before the media step. Review affected children and links. Existing imports are unchanged. Check earlier results against the original export before publishing.
- **Backups and storage.** Failed backups identify [missing originals](docs/content/operations/backup.md#repair-missing-originals). Media can remove an absent file’s record only after it is trashed and unreferenced. New SQLite files are private on POSIX systems. [Site health](docs/content/operations/health.md#data-permissions) flags broad permissions on existing installations.
- **Keyboard access.** Shared builder dialogs use their visible heading as their accessible name. Forms submit buttons have a two-colour focus indicator on native and Tailwind sites.
- **Operations.** The handbook identifies its edition and documents [plugin recovery](docs/content/operations/troubleshooting.md#a-plugin-prevents-startup), [Tag Manager publishing rights](docs/content/admin/consent.md#connect-google-tag-manager) and [private security reporting](SECURITY.md).

### Upgrade and rollback

This patch introduces no database schema change from v0.2.0. Keep the previous project, exact dependency versions, configuration, operator extensions and authenticator keys. Take a verified backup of each site. [Rehearse the upgrade](docs/content/operations/hosting.md#updates) with a separate project and restored data. Check the actual rendered blocks, plugin settings and unpublished draft before switching traffic.

If a required component fails, keep the existing deployment in service. To [roll back](docs/content/operations/hosting.md#rollback) after a switch, stop writes, preserve the failed installation and use the previous project with a fresh restore of its matching pre-upgrade backup and keys. Reconcile any later writes before reopening traffic.

See [earlier releases](https://github.com/TLB-Labs/plinth/releases) for prior versions.
