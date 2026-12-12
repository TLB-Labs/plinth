# Transactional mail

Mail is **off by default**. Local sites and multisite children always use private invitation, reset and privacy confirmation links. A hosted primary site can opt in to account email, privacy confirmations and two optional owner notifications.

## Operator setup

Create the owner locally first. The operator needs an HTTPS reverse proxy and a trusted, working [sendmail-compatible program](https://manpages.debian.org/bookworm/postfix/sendmail.1.en.html) on the same host. Provide the following environment variables to the Plinth process and restart it.

| Variable | Purpose |
| --- | --- |
| `PLINTH_ORIGIN` | Canonical HTTPS origin, for example `https://studio.example`. Omit any path or trailing slash. |
| `PLINTH_SENDMAIL_PATH` | Absolute path to the trusted executable, with no arguments. |
| `PLINTH_MAIL_FROM` | One bare sender address authorized by your mail system, for example `accounts@studio.example`. |

Unset **both** mail variables to turn mail off. Incomplete or malformed operator configuration prevents hosted startup. Plinth checks the format at startup. It only starts the program when a message is needed. Use regular ASCII mailboxes with a domain, without display names or recipient lists.

Plinth passes a plain text message to the program over standard input with fixed arguments `-i -t`. The child uses no shell and receives a minimal environment containing only the system search path. The mailer must be able to accept messages from the Plinth process account. Configure envelope handling, delivery authentication and credentials in the mail system. Keep the executable and its configuration outside folders that site users can modify.

The mailer has 15 seconds to accept each message. **Queued** means it exited successfully. Check the mail system for delivery and bounce information. Plinth has no persistent mail queue and never stores a raw reset or invitation token in its database. Treat the mailer’s spool, logs and recipient inbox as sensitive, since messages contain access links.

## Account delivery

**People → Invite** and **Manage → Create reset link** default to a link you can copy. Choose **Delivery → Email to this address** to queue it instead. The response contains its expiry and hides the secret. A replacement invalidates the previous link. If handoff fails, Plinth cancels that attempt and lets the administrator generate a new private link.

**Forgot your password?** now queues a reset directly to an active account’s saved email, including the owner. A usable existing link suppresses duplicate mail. An unsuccessful queue attempt leaves a manual request for an administrator where eligible. Keep [local owner recovery](accounts.md#password-recovery) available. Turning mail off disables redemption of self-service links while it is off.

Recovery follows [OWASP password recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html). Public requests get a generic response before lookup and delivery. Requests are limited per running process to six per address and 30 total each minute. Administrator-queued email has separate limits of the same size. URLs use the configured origin. Reset links last 30 minutes, invitations last 24 hours, and each works once. A successful reset revokes existing sessions and application passwords.

## Privacy confirmations

In **Tools → Privacy**, an administrator can explicitly choose **Email to this address** for an [export or erasure request](privacy.md). The message includes a single-use confirmation link that expires after 24 hours. It omits the requested action and any personal records. The link opens a review step. Confirmation still requires an administrator to complete the request separately. These messages share the administrator email limits above. The form defaults to a private link each time.

## Owner notices

Under **Settings → General → Owner notifications**, enable either new subscriber registrations or comments waiting for moderation, then publish the site. Both start off. Each notice type is limited to one per five minutes per process. Notices link to the relevant management page and omit subscriber details and comment content. A mail failure leaves the registration or pending comment intact.

## Editorial notes

Enable [editorial note notifications](../publishing/collaboration.md#mentions-search-and-unread-notes) under **Settings → General** and publish to notify eligible authors and mentioned teammates. This option starts off. The email links to the note behind sign-in. It leaves out the entry title, name of the writer and note text.
