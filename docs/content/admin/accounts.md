# People and sign-in

Open **People** at `/admin/people` to create the owner account. Plinth signs you in immediately. Choose a unique password of 15–256 characters and keep it in a password manager. Until this step, anyone who can reach the local editor has administrator access. If `PLINTH_PASSWORD` is set, HTTP Basic authentication as `admin` protects the editor and owner setup. Creating the owner disables that fallback, including after a restart.

Keep the HTTP server on loopback. Hosted single sites require a configured HTTPS origin, an existing owner and a trusted reverse proxy. Keep the database and backups private. A site-specific cookie name lets multiple local installations coexist, but cookies on the same hostname are shared across ports.

Save each form before leaving **People**. **Save profile** and **Change password** are separate actions. If you edit both forms, saving one asks whether to discard changes in the other. Cancel to return to the forms. When you close a person’s details or an invitation with unfinished edits, cancel the warning to keep editing.

## Two-step sign-in

**Available in v0.2.0 or later.** Every account can add an authenticator app, including the owner and subscribers. Start with administrators. Repeat setup on each site you use.

1. Open **People → My profile → Two-step sign-in** and choose **Set up authenticator**. Enter your current password.
2. Scan the QR code with your authenticator app. Alternatively, enter the **Manual setup key** in the app and choose a time-based code with six digits, SHA-1 and a 30-second interval. Plinth generates the QR code locally. Keep the QR image and key private.
3. Enter the current six digits and choose **Turn on two-step sign-in** within ten minutes. Setup takes effect only after the code works. Leaving before that point keeps your existing sign-in method.
4. Save the ten **Recovery codes** away from your phone, for example in a secure password manager. The dialog shows them once. Each code works once. Clear any copied codes from your clipboard.
5. Sign out and test signing in. After your password, enter a fresh code within five minutes. Wait for the next code if you just used one. Starting another sign-in replaces the pending request.

If you lose your phone, enter an unused recovery code after your password. This closes other browser sessions. **Keep a second unused code** to confirm a change. In **My profile**, choose **Turn off**, enter your password and a different recovery code, then enrol your new device immediately. If you still have access to the app, use **Replace recovery codes** whenever your list is low or exposed. Replacement invalidates the entire old list.

Turning two-step sign-in on or off and replacing codes starts a new session in this browser and signs out other browsers. Application passwords stay active. Review them separately under **My profile**. Browser sign-in requires a second factor even after a password reset, including the local recovery command. If you lose both factors and every recovery code, there is no password-only override. Preserve your authenticator backup and the operator’s [separate site key](../operations/backup.md#authenticator-key).

Plinth uses [time-based one-time passwords](https://www.rfc-editor.org/rfc/rfc6238.html). It accepts the adjacent 30-second intervals for clock drift and rejects a previously accepted interval or an older one. Use automatic time on your phone and server. Only enter codes on the correct site. Authenticator codes can be phished. See [OWASP’s guidance on multi-factor authentication](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html).

## Manage access

Administrators can **Add person** with an initial password or **Invite** someone to choose their own. An invitation reserves the email and role for 24 hours. Copy the link when it appears and share it privately with the intended recipient. A loopback link opens on the machine running the site. On hosted sites with [transactional mail](mail.md), choose **Delivery → Email to this address** to queue an invitation directly. The recipient opens the link, chooses a password and signs in with the invited email.

**Active links** lists pending invitations and password resets. Each link works once. Revoke a link to cancel it, or issue a replacement to invalidate its predecessor. Only the person creating a private copy can copy it, and only while the result dialog is open. Emailed links are hidden. An owner’s self-service reset stays private to that owner.

Choose **Manage** beside a teammate to change their display name, email, role or password. **Deactivate account** removes access and keeps their bylines intact. Clear the checkbox to reactivate the account.

From v0.7.0, administrators and editors can find those entries in **Posts → All authors** by the writer’s name followed by **(deactivated)**. Quick edit lets you keep the existing credit or choose an active writer. New entries and bulk edits can only assign active writers. Visitors still see the byline, with the deactivated writer’s bio, avatar and website hidden.

Search by name or email, then narrow the list by role or active status. Select people and choose **Change access** to change roles, deactivate accounts or reactivate them. **Select all** includes eligible people on the current page of 25. Changing filters clears the selection. Review the names before applying. A role change preserves each account’s active status. Administrators must be managed individually. If someone’s access changed since the page loaded, the entire selection is left unchanged.

| Role | Server permissions |
| --- | --- |
| Administrator | Manages the site, settings, people, media and all content. |
| Editor | Edits and publishes pages and posts, reviews submissions, and manages media. |
| Author | Uploads media and edits, publishes or deletes their own posts. Can read their own private posts. |
| Contributor | Writes, edits and deletes their own public-visibility drafts and submits them for review. Cannot publish, upload, or edit scheduled, private, password-protected or trashed content. |
| Subscriber | Manages their own profile and sign-in credentials. |

If a bookmark leads to a screen your role cannot open, **Access denied** gives you a way back to **Dashboard** or, for a subscriber, **My profile**. Ask an administrator to check your role if you need access.

The owner is an administrator. Other administrators cannot change the owner’s credentials, role or status. Nobody can change their own role or deactivate themselves. All accounts can open **My profile** at `/admin/people#profile` to edit their display name, change their email or password, manage application passwords, or sign out. Changing your email or password requires your current password.

## Remove an account and reassign work

Choose **Manage → Remove account** for a permanent departure. Use deactivation for a temporary suspension. The owner and the administrator performing the removal are protected.

1. Review the number of current entries, including drafts and Trash. If there are any, choose a recipient. Active administrators and editors can take any entry. Active authors can take posts only.
2. Type the person’s email address, then select **Remove account permanently**. If the draft has changed, reopen the dialog to review the current entries.
3. Publish the site when the new bylines are ready to go live. Removing an account does not publish pending edits.

Reassignment and account retirement happen in the same database transaction. Plinth revokes sessions, application passwords and outstanding account links, removes the sign-in email, password, authenticator enrolment, recovery codes, website, biography and profile image reference, and makes the email available for a new account with a different ID. The changes apply to this site only.

**Removal preserves the editorial record.** The original account ID and display name remain for earlier bylines and revision history. Old releases, [draft recovery copies](../publishing/revisions.md#recover-a-saved-draft), comments and editorial notes remain intact. A replacement that would assign an entry back to an inactive author is blocked. If someone requests anonymization, use [Tools → Privacy](privacy.md) **before removing the account**. After removal, the original email no longer identifies that account for privacy requests. Anonymization preserves content ownership, so reassign entries first if needed.

## Subscriber registration

Self-registration is off by default. After creating the owner, enable **Allow visitors to register as subscribers** in Settings and publish the site. The **Create an account** link then appears at `/admin/login`. The server always creates a subscriber, regardless of fields supplied by the client. Existing accounts and active invitations keep their original credentials and role.

Registration does not verify email ownership. Enable it only where that is appropriate. Confirm a person’s identity independently before granting additional privileges or sharing a recovery link.

## Public profiles and sessions

Your display name, image, biography and website can appear on published work. Use a complete HTTP or HTTPS address without embedded credentials. The public author data excludes sign-in email addresses. Deactivating someone keeps the byline and hides their image, biography and website.

Administrators, editors and authors can use **My profile → Choose image** to select a photo from this site’s media library. An administrator can also choose a photo for a teammate under **Manage**. Choose **Use initials** to clear the image. Save the profile to update existing author blocks. The image URL must belong to an active library image on the same site. Removing a profile image or erasing a profile leaves the media file in the library.

**My profile → Signed-in sessions** lists sign-in and expiry times. You can disconnect one other session or all other sessions while keeping this browser signed in. Use **Sign out** to end the current session. Application passwords are managed separately.

## Password recovery

On the sign-in screen, choose **Forgot your password?** and enter your email address. Plinth gives the same acknowledgement for every valid address.

- By default, a request for an active account other than the owner appears under **People → Password requests**. Contact an administrator privately to receive a link.
- When the operator enables [transactional mail](mail.md), check the account’s inbox. This includes the owner. An existing reset link stays valid until it expires or is used or revoked. If a message does not arrive, check with the administrator.

After verifying the person’s identity independently, an administrator can use **Create reset link** on the request or under **People → Manage**. Copy the link and hand it to the verified person privately, or choose email delivery where available. The link expires in 30 minutes. Requesting a reset leaves the current password and sessions alone. Completing the reset revokes all sessions and application passwords, then the person signs in normally. Administrators can also set a new password directly under **Manage**.

For a locked-out owner, run the recovery command locally from the project directory with access to the site’s database. Use the same `PLINTH_DATA` directory as the server if you changed it. In zsh, the following prompt hides input and keeps the password out of shell history.

```zsh
read -rs 'new_password?New Plinth password: '
printf '\n'
printf '%s' "$new_password" | npm run reset-password -- owner@example.com
unset new_password
```

Replace `owner@example.com` with the account’s email. Recovery only updates an existing active account. It does not create accounts, change roles or reactivate disabled users.

## Application passwords

Under **My profile → New application password**, name the client and enter your current sign-in password. Save the generated value when it appears. Send it to the REST API in the `Authorization` header as `Bearer <application password>`. The client inherits the account’s API permissions. An administrator’s application password can [invite, change access for or remove non-administrators](../developers/community-api.md#manage-accounts). Use an account with only the permissions the client needs. Manage passwords and sessions in People. Choose **Revoke** to disconnect a client.

## Enforcement

The server checks roles and ownership of the stored content before applying changes. `can(user, action, page)` checks a permission and `requirePermission` rejects denied actions with status 403. The site-wide actions are `admin`, `site`, `review`, `write` and `upload`. Page actions are `edit`, `delete`, `publish` and `readPrivate`. Unknown actions are denied. Creating a post and transferring its ownership require separate checks at the content endpoint.

Browser account writes require the same origin, an `X-Plinth: editor` header and a JSON body. Session cookies expire after seven days and use HttpOnly and SameSite Strict. Sign-out revokes the current session. Email, role, password and activation changes revoke all the account’s sessions and application passwords. A user changing their own credentials receives a fresh session.

Sign-in passwords and second factors each have a rolling limit of six failed or pending checks per account and 30 per [source network](../operations/hosting.md#visitor-addresses-behind-a-proxy) each minute. Unknown email addresses get the same sign-in error and limits. Registration, recovery and link redemption have separate limits. Each successful check releases its own reservation.

From v0.6.0, signed-in security changes have their own password and second-factor limits, using the same counts. If public sign-in is temporarily limited, stay signed in and use **My profile** to secure the account. You still need the current password for sensitive changes and a valid code where requested. A new session or a different address does not reset the account’s allowance. For a lost session, follow [password recovery](#password-recovery).

Plinth uses salted scrypt for account passwords and stores only SHA-256 digests of random session, application and handoff tokens. Invitation and reset secrets travel in the URL fragment. The sign-in page removes the fragment from browser history and submits it in the same-origin request body. Security changes revoke outstanding links issued by or for the affected account.

The scrypt work factors follow [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt). See also [OWASP session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html#cookies) and [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).
