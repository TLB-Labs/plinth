# Troubleshooting

Start with the symptom. Keep your browser tab open if it contains work that has not reached the server.

## The home address opens the editor

Until a site has its first release, `/` opens the editor. Choose **Publish**, review which entries are ready and choose **Publish site**. The editor remains available at `/admin`.

## The server will not start

Check the terminal for a startup failure and the setting to review. A failed start leaves public status unconfirmed. Another process or a cache might still serve the site. Check the affected hostname and [readiness](health.md#traffic-checks) separately. Use `PLINTH_SAFE_MODE=1` for recovery, or unset it for normal startup. The startup line identifies safe mode when it is on.

Run `node --version` and check that the project has Node.js 24 or newer. Install dependencies with `npm ci` in the project root. For a fresh project created with `--no-install`, first run `npm install` to create the lockfile. On a Tailwind site, build the stylesheet with `npm run build:css` before `npm start`, or use `npm run dev` locally. Keep optional platform packages enabled for Sharp and esbuild. If a port is already in use, choose another port and check that a second process is not opening the same database.

For hosted installations, verify the exact HTTPS origin and create an owner locally before starting with `PLINTH_ORIGIN`. Check the [hosting guide](hosting.md) for hostname, port and proxy requirements. If the message mentions a database version, [check the release and restore procedure](backup.md#upgrade-and-roll-back). Do not lower the version number by hand. If the process runs but the site returns HTTP 503, [check Plugins](#a-plugin-prevents-startup).

## I cannot sign in

Use the same scheme, hostname and port where you created the account. Check the email address. Ask the site owner to verify that your account is active or send a new invitation. See [password recovery](../admin/accounts.md#password-recovery) for the owner’s local recovery command.

For [two-step sign-in](../admin/accounts.md#two-step-sign-in), wait for a fresh code and synchronise your device clock. If the sign-in expires, enter your password again. After too many attempts, wait a minute. A missing authenticator key after a restore requires the [original key file](backup.md#authenticator-key). Password resets leave two-step sign-in enabled.

If several people see a limit at once, check [how the proxy supplies visitor addresses](hosting.md#visitor-addresses-behind-a-proxy). A busy password checker can also return HTTP 429. Retry shortly. Use [Sign-in security](health.md#sign-in-security) to check the counts.

## The editor reports a conflict

Another writer or tab may have changed the draft. Open the change review and compare the incoming and local versions. Save a separate copy of important text before replacing it. For a reopened tab, check [recovering unsaved edits](../publishing/revisions.md#recover-unsaved-edits). A local recovery copy is tied to the editing session.

## I need the draft from before a replacement

On v0.5.0 or later, ask an administrator to open **History → Draft recovery copies** in the builder. Use the copy number from the restore or import message. Otherwise match the time and reason. [Review the saved draft](../publishing/revisions.md#recover-a-saved-draft) before restoring it. This replaces the whole working draft and leaves the live release alone.

If a comparison has gone stale, save or reconcile the latest edits and compare again. If storage or validation prevents the restore, leave the existing draft and copy in place. Check disk space, current permissions and the project files required by the selected snapshot. A lost response can mean the server committed the change. Check the current draft and copy list before trying again.

If work never reached the server, check [unsaved edits in the original browser](../publishing/revisions.md#recover-unsaved-edits). For an older installation or a copy removed during cleanup, inspect a [backup in a separate directory](backup.md#restore-to-a-new-location).

## The public page looks different

1. Check for **Saved**, then open **Preview in a new tab**.
2. Check the entry’s status, date, visibility and assigned template.
3. Verify whether the change affects a single entry or also depends on site settings, a theme, a menu or an active plugin. Publish the site to release shared changes.
4. Check the visitor URL in a signed-out window and inspect the cache policy at the proxy.

## An upload is rejected

Check the [supported media types and sizes](../publishing/media.md). In a network, check the [site quota and allowed categories](../admin/network.md#set-media-limits). Files in Trash still use space. Avoid permanently deleting originals to free space without checking where they are referenced and taking a backup.

## Publication failed or was not confirmed

**If you tried to withdraw or restrict a page, assume the previous page may still be public.** For an urgent withdrawal, [block public traffic at the host](hosting.md#contain-a-failed-withdrawal) and keep a private recovery route. A green readiness check can mean the old release is still serving.

- **Publication failed** means the server rejected the change. Check the reported step. A draft validator, a publication validator, an HTML filter or a renderer on another page can block withdrawal. Keep unsaved edits and ask an administrator to check **Plugins** and the operator log. Disabling a plugin and publishing the whole site could remove a safeguard or publish unrelated edits.
- **Publication not confirmed** means the editor could not confirm what happened. Keep the tab open. Check the live site in a signed-out window and compare **History** before trying again. Reconnect and save any remaining draft work.

## A plugin prevents startup

In v0.2.2 and later, an affected site can return a temporary maintenance response while its editor services and other sites stay online. Start at `/admin/plugins` on the affected site. Sign in as an administrator. Check the plugin ID, whether it is a project file, included plugin or installed package, the failed step and whether the draft or published release uses it. **Tools → Site health** links to the same recovery screen.

Plinth writes a line to the operator log when a refresh fails, the site enters maintenance or the running site recovers. Look for the site host (or `primary` for the local site), plugin ID where known, phase, outcome and next step. Plinth omits the underlying exception. For a failed import or registration, check the matching source locally. **Restart Plinth after changing module files**, then check the affected site.

| What you see | What to do |
| --- | --- |
| Missing module, block renderer, companion or validator | Restore the browser file, matching server companion and any helpers from the working project. Keep names and case identical. |
| Duplicate ID | Check for both `.ts` and `.js` copies. Keep the intended file pair. |
| Reserved Plinth plugin ID | Project plugin filenames cannot start with `Plinth` in any letter case. Move the conflicting files out of `plugins/` if you intended to use the included plugin. For an existing custom plugin, return to the working release and migrate its blocks and settings to a new ID before upgrading. Renaming files alone leaves references behind. |
| Unsupported browser or server apiVersion | Restore a compatible file pair. Check the default export of each file separately. Both accept the number `1` or an omitted `apiVersion`. Changing the declaration alone cannot make newer code compatible. |
| Import or registration failure | Review the module exports, installed dependencies, routes, form choices and abilities. Reinstall from the matching lockfile. |
| Browser build failure | Keep Node.js imports and server-only helpers in the server companion. Run the browser build again by restarting the restored project. |
| Incompatible settings or a render failure | Restore the version that understands the saved values. Test the page that uses the block or filter before changing settings. |
| Publication refused | The old release and latest saved draft remain. Keep a copy of unsaved edits. Resolve the reported check, review the draft and publish again when ready. Plinth never retries the publication for you. |

If the site cannot rebuild its committed pages at startup, it has no stored HTML to fall back on. Visitors receive a non-cacheable HTTP 503 with the published site’s name and a one-minute retry suggestion. Plinth uses the published language when supported and falls back to English. This page needs no theme or plugin. A running site may continue using previously rendered pages after a failed feed refresh until the next scheduled change. If a profile or permissions change invalidates those pages, Plinth withdraws them on a failed rebuild. Check [readiness](health.md#traffic-checks) for the affected hostname.

During maintenance, all `/api/v1` requests receive HTTP 503, including signed-in requests. Use the separate admin recovery screen. Uploads and some assets may remain accessible. The one-minute hint tells visitors when to try again. A later scheduled change can trigger a rebuild. If the final scheduled change fails, use **Retry live release** after repair. Plinth schedules no further timed attempt for that release.

### Retry a failed live release

1. Open **Plugins** as an administrator on the affected site. Check the hostname. If you need to [contain an urgent withdrawal](hosting.md#contain-a-failed-withdrawal), keep traffic blocked. Rebuilding the current release can make previously published material available again.
2. If a temporary fault has cleared, choose **Retry live release**. This rebuilds the last committed release, including any scheduled entries now due. Your draft, release history and publishing notifications stay unchanged. A rejected publication or withdrawal needs a separate review and publish.
3. If the rebuild fails again, check the reported plugin and step. A retry cannot reload files. After restoring matching project files or dependencies, restart Plinth in normal mode. The retry is unavailable in safe mode.
4. Check [readiness](health.md#traffic-checks) and visit the affected URLs while signed out. If the confirmation was lost, check the site and reload **Plugins** before retrying. In a network, verify each affected hostname separately.

Search results and password prompts are rendered on demand. If a plugin fails while rendering one of these views, that view returns HTTP 503 until Plinth rebuilds the release. Other prepared pages stay available. Check the failing view again after repair, even when the readiness check passes.

If **Updates** reports an incompatible site catalog, check the named entry in `catalog.json`. Replace it with a package for API 1 or correct a reserved plugin ID, then choose **Check again**. The built-in gallery stays available while automatic updates pause. To return to an earlier JSON package, review both versions and confirm **Restore** or **Downgrade**. This changes the draft and turns off automatic updates for that package.

### Restore the plugin

1. On the working site, record which plugins are active, their saved settings and a representative public URL for each. Choose something you can recognise, such as a studio note with its exact copy or the reading-time label on an article. Record an unpublished edit separately.
2. Prepare a separate project with the intended lockfile, themes, browser modules and any `.server.ts` or `.server.js` companions. Compare them with the working project and the inert files under `extensions/` in a [fresh restore](backup.md#restore-to-a-new-location). Include helper files and dependencies from the project. Plinth never installs code from the backup automatically.
3. Keep the restored data private. Restore its matching authenticator key if needed. Disconnect production integrations, including live tags, and use a separate browser profile. Run `npm ci` and `npm run typecheck`. On a Tailwind site also run `npm run build:css`. Start normally on loopback using the restored copy.

```sh
PLINTH_DATA=/path/to/studio-restored PORT=4091 npm start
```

4. Check `/api/ready` and the public page while signed out. Compare the actual block text, appearance and behaviour, then sign in and check the plugin list, settings, draft, media and [Site health](health.md). Restart and repeat for each site before opening traffic. Check the server files manually on the first upgrade from v0.2.0 or v0.2.1. Those versions did not record which companions or validators were present.
5. If the check fails, stop the candidate. Restore the trusted files under their original names and retry with a fresh copy. Stay on the prior installation until the checks pass. If you have already switched, follow [rollback](hosting.md#rollback). Run only one writer per data directory.

### When safe mode helps

If the draft cannot open or you intend to retire a broken plugin, stop the rehearsal server. Start the same restored copy with operator and included plugin modules disabled. This switch affects every site in the process.

```sh
PLINTH_DATA=/path/to/studio-restored PORT=4091 PLINTH_SAFE_MODE=1 npm start
```

Open `/admin/plugins`. Use **Download draft** for a JSON copy of the current content and settings. Keep a full [backup](backup.md) as well. Safe mode disables publication. To keep the plugin, stop here, restore its files and restart with `PLINTH_SAFE_MODE` unset. A healthy restart rebuilds the last published release and leaves the newer draft unpublished.

### Retire a plugin from a broken draft

For a working project plugin, use [normal retirement](../developers/extensions.md#retire-a-project-plugin) to migrate authored content first. Safe-mode removal deletes the listed draft content and creates no recovery copy.

1. Back up the site and sign in to **Plugins** in safe mode. Choose **Review removal** beside the exact plugin ID.
2. Review the activation, settings, blocks, shortcodes and reusable designs listed for removal. Built-in shortcodes such as `[search]` stay in place even if a project plugin has the same name. If a pattern would become empty it is removed too. Cancel to keep everything.
3. To proceed, type the plugin ID exactly and choose **Remove from draft**. If another administrator changed the draft, reload and review the new list. The action changes only the current draft. It leaves previous releases, existing recovery copies, project files, plugin options and stored form responses in place.
4. Restart normally and inspect the changed entries, templates, menus and links. Restore any other required plugins. If the previous release still depends on a missing plugin, visitors continue to see maintenance until you repair it or explicitly publish the reviewed site. Publish the **whole site** to change the active plugin list. Check readiness and the affected pages before reopening traffic.

Keep the server account and project files under trusted operator control. A plugin can run code with the server’s privileges. Safe mode does not undo changes a module made while it was running.

## Gather details for a report

For a suspected vulnerability, [report it privately to the maintainers](https://github.com/TLB-Labs/plinth/security/advisories/new). Keep sensitive details out of public issues.

For other problems, run [Site health](health.md) again. Include the step that failed, what you expected, the browser and the result from **Copy system info**. Remove personal information from screenshots. Keep database files, private drafts, cookies and application passwords out of reports.
