# Transactional mail

Mail is **off by default**. Local sites and multisite children always use private invitation, reset and privacy confirmation links. A hosted primary site can use one mail service for account email, privacy confirmations, owner notices and editorial notes.

## Operator setup

Create the owner locally first and set up an [HTTPS reverse proxy](../operations/hosting.md#an-https-origin). Set these environment variables for the Plinth service and choose one delivery method below.

| Variable | Purpose |
| --- | --- |
| `PLINTH_ORIGIN` | Canonical HTTPS origin, for example `https://studio.example`. Omit any path or trailing slash. |
| `PLINTH_MAIL_FROM` | One bare sender address authorized by your mail system, for example `accounts@studio.example`. Use a regular ASCII mailbox with a domain, without a display name or recipient list. |

Restart Plinth after making changes. Incomplete or conflicting mail settings prevent hosted startup. Startup checks the configuration format. Plinth connects to the relay or starts the local program only when sending a message. To disable mail, unset `PLINTH_MAIL_FROM`, `PLINTH_SENDMAIL_PATH` and all `PLINTH_SMTP_*` variables and restart. Keep `PLINTH_ORIGIN` in place for hosting.

### Authenticated SMTP

Ask your provider for a submission hostname, port, encryption mode and credentials. Leave `PLINTH_SENDMAIL_PATH` unset. Supply the following settings through your hosting service's protected environment. Keep passwords out of site content, source control, shell history and screenshots. Plinth has no credential fields in the editor.

| Variable | Value |
| --- | --- |
| `PLINTH_SMTP_HOST` | Relay hostname matching its certificate, such as `smtp.studio.example`. Omit the protocol and port. |
| `PLINTH_SMTP_USER` | Required relay login, which may differ from the sender address. |
| `PLINTH_SMTP_PASSWORD` | Required password or app password for that login. Use a dedicated sending credential. |
| `PLINTH_SMTP_SECURITY` | `tls` (default) starts encrypted. `starttls` requires the relay to upgrade the connection before authentication. |
| `PLINTH_SMTP_PORT` | Optional port number, defaulting to `465` for `tls` and `587` for `starttls`. Changing the port alone leaves the encryption mode unchanged. |

Both modes require TLS 1.2 or newer and a trusted certificate. If delivery fails, check the host, encryption mode, port, login, sender authorization and the provider's logs. Plinth refuses an insecure connection and keeps relay diagnostics out of the editor.

### Local sendmail

Leave all `PLINTH_SMTP_*` variables unset. Set `PLINTH_SENDMAIL_PATH` to the absolute path of a trusted [sendmail-compatible program](https://manpages.debian.org/bookworm/postfix/sendmail.1.en.html) on the same machine, without arguments.

Plinth passes a plain text message to the program over standard input with fixed arguments `-i -t`. The child uses no shell and receives a minimal environment containing only the system search path. The mailer must be able to accept messages from the Plinth process account. Configure envelope handling, delivery authentication and credentials in the mail system. Keep the executable and its configuration outside folders that site users can modify.

### Check delivery

After restarting, sign in as an administrator and look for **Settings → General → Email notifications**. This confirms that the site has mail configured. **Queued** means the relay accepted the message or the local program exited successfully within the 15-second handoff window. Check the mail system for final delivery and bounce information.

Plinth has no persistent mail queue and never stores a raw reset or invitation token in its database. Treat the mailer's spool, logs and recipient inbox as sensitive, since messages contain access links.

For a complete example, [send a bakery enquiry and check the owner's notification](../tutorials/morrow.md#email-the-bakery-owner). The practice site captures mail locally.

## Account delivery

**People → Invite** and **Manage → Create reset link** default to a link you can copy. Choose **Delivery → Email to this address** to queue it instead. The response contains its expiry and hides the secret. A replacement invalidates the previous link. If handoff fails, Plinth cancels that attempt and lets the administrator generate a new private link.

**Forgot your password?** now queues a reset directly to an active account’s saved email, including the owner. A usable existing link suppresses duplicate mail. An unsuccessful queue attempt leaves a manual request for an administrator where eligible. Keep [local owner recovery](accounts.md#password-recovery) available. Turning mail off disables redemption of self-service links while it is off.

Recovery follows [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). Public requests get a generic response before lookup and delivery. In v0.2.1 and later, recovery requests are limited to six per email address and 30 per [source IP](../operations/hosting.md#visitor-addresses-behind-a-proxy) per minute. Delivery of self-service links and administrator-queued mail have separate budgets of six per recipient and 30 per site each minute. If the self-service mail budget is exhausted, eligible non-owner requests go to manual review. URLs use the configured origin. Reset links last 30 minutes, invitations last 24 hours, and each works once. A successful reset revokes existing sessions and application passwords.

## Privacy confirmations

In **Tools → Privacy**, an administrator can explicitly choose **Email to this address** for an [export or erasure request](privacy.md). The message includes a single-use confirmation link that expires after 24 hours. It omits the requested action and any personal records. The link opens a review step. Confirmation still requires an administrator to complete the request separately. These messages share the administrator email limits above. The form defaults to a private link each time.

## Owner notices

Under **Settings → General → Email notifications**, choose which events should email the owner. New subscriber registrations, comments waiting for moderation and [Plinth Forms responses](../plugins/forms.md#email-the-owner) each have their own switch. Activate Plinth Forms in the draft to see its switch. All start off. Save changes and publish the site to apply them.

Each kind of notice is limited to one attempt per five minutes per running process. A notice links to the relevant management page and omits subscriber details, comment content and form answers. Failed notices leave registrations, pending comments and stored responses intact. Review those screens regularly even when no email arrives.

In v0.2.2 and later, the Forms switch also covers **Plinth Forms inbox capacity warning**. When an accepted response brings the shared count to 90 or more out of 100, this warning replaces the ordinary response notice. It has a separate five-minute limit. Follow the link to [export and review responses](../plugins/forms.md#review-and-remove-responses). At 100, further submissions are rejected and trigger no mail.

## Editorial notes

Enable [editorial note notifications](../publishing/collaboration.md#mentions-search-and-unread-notes) under **Settings → General** and publish to notify eligible authors and mentioned teammates. This option starts off. The email links to the note behind sign-in. It leaves out the entry title, name of the writer and note text.
