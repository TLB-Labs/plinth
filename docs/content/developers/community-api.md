# Comments and people over REST

Use [REST authentication](api.md#authentication-and-draft-versions). Paths here start at `/api/v1`. Add `?context=edit` to every management read. Without it, GET and HEAD use the published author list and approved public comment threads, even with credentials. Writes always require authentication. Keep account emails and moderation responses private.

Collections return `{items,total,page,pages,perPage}`. Use `page` and `per_page` (1–100, default 20). Details return `{item}`. Existing records include an opaque `revision` for the current fields. Include that string in the JSON body of each change to an existing record, including replies and DELETE. An outdated revision returns 409. Read the record again and reconcile changes. The site draft version is a separate number required for account removal. Request bodies are limited to 32 KiB.

## Moderate comments

Editors and administrators can manage comments. Use a site account when replying. The server supplies the authenticated person's display name and identity. Guest addresses, user IDs and browser identifiers are excluded from comment responses.

| Method and path | Operation |
| --- | --- |
| GET `/comments?context=edit` | List newest first. Filter by `pageId`, `search` (name or text), and `status` (`all`, `pending`, `approved`, `spam`, `trash`). |
| GET `/comments/{id}?context=edit` | Read a comment, its status, source, parent information and `canReply`. |
| PATCH `/comments/{id}` | Include either `text` (1–4,000 characters) or `status` (one of the four record states). |
| POST `/comments/{id}/reply` | Include `text` to reply as yourself. Returns the new comment with HTTP 201. |
| DELETE `/comments/{id}` | Move to Trash. Include `force:true` to permanently delete a trashed comment with no remaining replies. Delete child replies first. |
| POST `/comments/{id}/restore` | Return a trashed comment to pending review. Approve it separately when ready. |

For example, send the following JSON to PATCH an existing comment. Replace the revision with the value from the latest edit response.

```json
{"revision":"revision-from-the-comment","status":"approved"}
```

Moderation takes effect immediately. Approved replies under a hidden parent stay hidden. Replies require a public, open discussion, a visible parent and room under the configured depth limit. An erased comment cannot be edited or replied to. Restore trashed comments before editing.

## Manage accounts

A configured account holder, including a subscriber, can GET `/users/me?context=edit` and PATCH `/users/me`. Send the current revision and one or more of `name`, `bio`, `url` or `avatar`. Use an empty string to clear an optional field. Setting a new avatar requires upload access and an existing image in the site's media library. Manage email, passwords, sessions and application credentials in [People](../admin/accounts.md).

Editors can use the user collection and detail routes as an author picker. They receive only active authors' IDs and display names and can search by name. Administrators see account emails, roles, status and public profile fields. Removed accounts are excluded. REST access changes and invitations are limited to editor, author, contributor and subscriber roles. Manage administrators individually in People. The owner and the caller's own access are protected.

| Method and path | Administrator operation |
| --- | --- |
| GET `/users?context=edit` | Search names or email addresses with `search`. Filter by `role` and `status=all\|active\|disabled`. |
| GET `/users/{id}?context=edit` | Read an account and the current site `version`. |
| POST `/users` | Request a new invitation using `name`, `email`, `role` and `delivery:"email"`. |
| PATCH `/users/{id}` | Include either `role` or the boolean `disabled`. A change revokes the account's sessions, application passwords and outstanding account links. |
| GET `/users/{id}/removal?context=edit` | Review `item`, the number of affected draft entries in `count`, eligible `authors` and site `version`. |
| DELETE `/users/{id}` | Include `revision`, `version`, `confirm` matching the account email and, if there are entries, `reassignTo` matching an eligible author ID. |

Invitations require [configured hosted email](../admin/mail.md). HTTP 202 indicates the mailer accepted the message. The response includes `sent` and `expires` inside `item` and omits the invitation secret. The recipient must open the emailed link and choose a password within 24 hours to create the account. Existing accounts and pending invitations return 409. Use People for private handoff or to replace a pending invitation.

Removal reassigns working entries and revokes access in one transaction. Earlier releases keep their bylines, and the record keeps its ID and display name. Comments remain. Review [privacy erasure](../admin/privacy.md) before removal when personal data must be anonymized.
