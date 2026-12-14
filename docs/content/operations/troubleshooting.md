# Troubleshooting

Start with the symptom. Keep your browser tab open if it contains work that has not reached the server.

## The home address opens the editor

Until a site has its first release, `/` opens the editor. Choose **Publish**, review which entries are ready and choose **Publish site**. The editor remains available at `/admin`.

## The server will not start

Run `node --version` and check that the project has Node.js 24 or newer. Install dependencies with `npm ci` in the project root. For a fresh project created with `--no-install`, first run `npm install` to create the lockfile. On a Tailwind site, build the stylesheet with `npm run build:css` before `npm start`, or use `npm run dev` locally. Keep optional platform packages enabled for Sharp and esbuild. If a port is already in use, choose another port and check that a second process is not opening the same database.

For hosted installations, verify the exact HTTPS origin and create an owner locally before starting with `PLINTH_ORIGIN`. Check the [hosting guide](hosting.md) for hostname, port and proxy requirements.

## I cannot sign in

Use the same scheme, hostname and port where you created the account. Check the email address. Ask the site owner to verify that your account is active or send a new invitation. See [password recovery](../admin/accounts.md#password-recovery) for the owner’s local recovery command.

For [two-step sign-in](../admin/accounts.md#two-step-sign-in), wait for a fresh code and synchronise your device clock. If the sign-in expires, enter your password again. After too many attempts, wait a minute. A missing authenticator key after a restore requires the [original key file](backup.md#authenticator-key). Password resets leave two-step sign-in enabled.

If several people see a limit at once, check [how the proxy supplies visitor addresses](hosting.md#visitor-addresses-behind-a-proxy). A busy password checker can also return HTTP 429. Retry shortly. Use [Sign-in security](health.md#sign-in-security) to check the counts.

## The editor reports a conflict

Another writer or tab may have changed the draft. Open the change review and compare the incoming and local versions. Save a separate copy of important text before replacing it. For a reopened tab, check [recovering unsaved edits](../publishing/revisions.md#recover-unsaved-edits). A local recovery copy is tied to the editing session.

## The public page looks different

1. Check for **Saved**, then open **Preview in a new tab**.
2. Check the entry’s status, date, visibility and assigned template.
3. Verify whether the change affects a single entry or also depends on site settings, a theme, a menu or an active plugin. Publish the site to release shared changes.
4. Check the visitor URL in a signed-out window and inspect the cache policy at the proxy.

## An upload is rejected

Check the [supported media types and sizes](../publishing/media.md). In a network, check the [site quota and allowed categories](../admin/network.md#set-media-limits). Files in Trash still use space. Avoid permanently deleting originals to free space without checking where they are referenced and taking a backup.

## A plugin prevents startup

Stop the affected process. Start the same installation with the same data directory and `PLINTH_SAFE_MODE=1`. In a macOS or Linux shell, use the following command.

```sh
PLINTH_SAFE_MODE=1 npm start
```

Review the [operator recovery steps](../developers/extensions.md#recover-from-a-broken-operator-plugin). Restore the working code and restart normally before publishing. Keep the previous module versions available.

## Gather details for a report

Run [Site health](health.md) again. Include the step that failed, what you expected, the browser and the result from **Copy system info**. Remove personal information from screenshots. Keep database files, private drafts, cookies and application passwords out of reports.
