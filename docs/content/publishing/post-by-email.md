# Post by email

Plinth accepts a new message from a trusted delivery program and creates a post in **Posts → In review**. It stays there through a normal site publication. An editor can revise and publish it. The site never reads a mailbox or sends an acknowledgment. [Outgoing notifications](../admin/mail.md) use separate settings.

## Connect a delivery program

1. Start with a configured owner. In **Settings → Writing**, check **Accept email drafts from a trusted mail system**. Save changes and publish the site. Clear the setting and publish again to close intake.
2. Use a dedicated Contributor account if the integration only submits posts for review. Create an [application password](../admin/accounts.md) under that account's **My profile**. The password carries the account's normal API permissions.
3. Have the mail operator route authenticated submissions from that one writer to the command below. Pass the complete original RFC 5322 message on standard input. A submitted **From** header must have exactly one mailbox matching that Plinth account. The header is an extra consistency check. The transport must verify the sender independently. Configure the delivery rule on authenticated submission or a similarly trusted source. Avoid a public catch-all, a shared forwarding address and unverified mail. See [sender authentication](https://www.rfc-editor.org/rfc/rfc7489.html) and [mail delivery to an external command](https://manpages.debian.org/bookworm/postfix/pipe.8postfix.en.html).
4. Set `PLINTH_APP_PASSWORD` in the delivery program's protected environment. Set `PLINTH_ORIGIN` to the exact receiving site's HTTPS origin without a trailing slash. If omitted, the delivery command uses `http://127.0.0.1` and `PORT` (default 4090). For a network child, use its own origin and a credential issued there. Redirects are refused. Keep credentials out of messages, shell history and command arguments.

For a local test with the variable already set, change the example sender to the account email, then run from the project directory.

```sh
npm run --silent mail-delivery <<'MESSAGE'
From: Editor <editor@example.test>
Subject: Saturday studio visits
Message-ID: <unique-visit-1@example.test>
Content-Type: text/plain; charset=utf-8

Doors open at ten.

Meet us in the courtyard.
MESSAGE
```

The command exits with 0 for a successful or repeated delivery, 65 for a rejected message, 75 for a temporary failure and 78 for invalid configuration. Keep the original Message-ID on retries. Stop the route and revoke the application password to disable a writer.

## Processing and privacy

- The subject becomes the title. Use a single subject up to 300 characters and a unique angle-bracketed Message-ID. Plain text is preferred. Blank lines start new editable paragraphs. HTML-only mail is reduced to text. Signatures and quoted text in a new message can become part of a draft. Inspect the draft before publishing.
- The writer's account supplies the author. The site's new-post defaults apply. Files and inline attachments are omitted. There are no remote resource requests. Automated mail, list mail and messages carrying In-Reply-To are rejected. Forwarding an existing conversation is discouraged.
- Limits are 2 MiB for the raw message, 64 KiB of headers, 100 MIME parts, 12 nested levels, 250,000 body characters and 500 paragraphs. Parsing uses [PostalMime](https://github.com/postalsys/postal-mime).
- SQLite stores the post and two delivery digests for deduplication. They cover the account plus Message-ID, and the normalized subject plus text. Replaying the same message creates no new post. Reusing the ID for changed content returns a conflict. The receipts survive entry deletion and backups. Plinth stores no raw email, recipient list or attachment as part of the delivery receipt. Mail transport logs and queues are separate.

## HTTP delivery

The command submits `POST /api/v1/mail` with an application password as a Bearer token and the original bytes as `Content-Type: message/rfc822`. Use an authenticated server-side client without browser headers. A new draft returns HTTP 201 with `id`, `version`, `pending` and `omittedAttachments`. A repeat returns HTTP 200 with `duplicate` set to true. A conflicting Message-ID returns HTTP 409. The endpoint is closed until the setting is published.
