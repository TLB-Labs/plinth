# Privacy policy and requests

## Choose a policy page

Open **Settings → Privacy** at `/admin/settings#privacy`. Choose a page and **Save changes**, or select **Create a blank draft** to save a new selection and open it in the builder. The draft copies the home page’s header and footer when present and leaves the policy text empty. Write and review the policy for your own site.

Make the page public and publish the site to apply the selection. Sign-in, registration, guest comment forms and the optional [cookie banner](consent.md) then link to the published page. Add [Cookie details](../editor/blocks.md#cookie-details) in the builder to show your service list and a way to revisit consent. The link follows page URL changes. Drafts, future publications, private or password-protected pages, trashed pages and posts indexes do not supply public links. Publishing an individual page does not publish a pending change to the selected page in Settings.

To remove the link, choose **No policy page**, save and publish the site. The page itself remains. Clear or change the selection before deleting the page permanently.

If you add [external verification to a form](../plugins/forms.md#add-an-external-check), explain the provider's role and any browser storage before the visitor loads it. The widget loads directly from the form. It runs independently of Tag Manager and the category switches in the banner. Local checks avoid that external request.

## Confirm and review a request

Use **Tools → Privacy** (`/admin/tools#privacy`) as a signed-in administrator. The local editor without an owner or legacy password cannot manage personal data. Application passwords cannot access this workflow.

1. Verify the person's identity and email address independently. Enter that address and choose **Export personal data** or **Erase personal data**.
2. Select **Create link** and share the link privately. On loopback, open it on the computer running Plinth. If the operator configured [transactional email](mail.md), you can instead choose **Delivery → Email to this address** and **Send email**. The mailer receives the link directly. A successful queue response does not guarantee delivery. If queuing fails, issue a new link. Possession of a link alone does not prove identity.
3. The requester opens the link and selects **Confirm request**. Opening it alone does not confirm anything. The confirmation page reveals no records and cannot export or erase data.
4. Select **Refresh requests**, then **Review**. Check the address, matching record counts and any retained account information. If **Form responses to review separately** appears, [check those leads](#review-separately). Download the JSON or explicitly confirm erasure. Reopen the preview if records have changed.

Links are single use. The entire request expires 24 hours after creation, including after confirmation. Creating another request for the same address and action replaces the previous link. **Cancel** removes an open request. Completed requests are removed, and erasure also cancels other requests for the same address or account. Expired records are cleared on the next administrator visit or action. If a download fails after generation, create a new request.

## Scope

| Records | JSON export | Erasure |
| --- | --- | --- |
| Account | Display name, email, profile, role, account status and recovery request time | Replace identity with a disabled placeholder, clear the password and profile, revoke sessions, application passwords and account links. Remove authenticator enrolment, recovery codes and pending sign-ins. |
| Sign-in records | Session expiry times, application names and creation dates, and matching invitation or reset metadata | Revoke access for an erased account. Remove pending invitations to the address. |
| Comments | Guest comments matching the normalized email and comments linked to the account ID, including earlier addresses | Remove the name, email, account link and text. Preserve comment IDs, status, dates and reply structure. |
| Editorial collaboration | The person's notes, attached quotes, reactions and IDs of notes read or mentioning them | Replace note author and text with placeholders. Clear attached quotes, mentions, read receipts and the person's reactions. Other people's notes and replies remain, including names typed into them. |
| Authored entries | IDs, types and titles from the working site | Keep editorial content and ownership IDs. Public bylines for erased profiles use a generic name. |

The owner, the administrator performing the action and the last active administrator retain their profiles and sign-in access. The preview identifies protected accounts. Their matching comments, notes and reactions are still in scope. Signed-in comments belonging to a different account are excluded even when their stored email matches.

Protect the JSON file. It can contain private notes and personal information. It excludes passwords, credential hashes, authenticator keys, recovery codes and tokens. Plinth does not keep a generated download on the server.

## On the visitor’s device

When [cookie consent](consent.md) is enabled, Plinth remembers the visitor's saved choice in the current browser for up to 180 days. Visitors can reopen **Cookie settings**, change individual choices or **Reject all**. Check each third party's own withdrawal and deletion process. Server-side personal data requests cannot change a browser setting or remove records held by another provider.

[Reading preferences](../editor/reading.md) and [checklists](../editor/checklists.md) offer **Remember on this device**. Each choice is optional. The site receives neither preferences nor ticks. Explain this storage in your policy if you use the blocks. On shared computers, visitors can turn the option off or clear site data in the browser. A server export or erasure cannot change a browser’s local data.

## Review separately

[Local page views](page-counts.md) use daily counts by published path. The counter has no record to look up by email or visitor. Check your hosting logs, any tag providers and any personal details in public URLs separately.

The preview looks for the email address anywhere in stored form answers, including free text, ignoring capitalization. Each possible match shows only the plugin ID, response number and date. Another person could have mentioned the address. Follow **Review responses in Plugins** and find the number in **Plugins → Responses** for [Plinth Forms](../plugins/forms.md) or the relevant inbox. Verify who submitted the response and check for other people's details before sharing or deleting anything.

The automated export excludes form responses and erasure leaves them in the inbox. Check separately for submissions that use another address or omit it. Administrators can permanently delete selected responses in the inbox. Describe what you collect and how long you keep it on your policy page.

The tool does not inspect text for names or quotations, attribute uploads to people, or rewrite media, editorial content, revision history, releases, [draft recovery copies](../publishing/revisions.md#recover-a-saved-draft), prior exports or backups. Review these separately, including imported bylines, embedded metadata, third-party integrations and information copied by others. Erasure updates current records. Before restoring older content, check for personal information that was subsequently removed. Use [retention](../operations/limits.md#storage-and-retention) to remove unneeded recovery copies. It cannot recall copies already distributed or guarantee physical removal from SQLite journals or storage.

New [backups](../operations/backup.md) exclude outstanding requests, sessions, application passwords, account links, two-step challenges and recovery codes. They include encrypted authenticator enrolments and require the [separate authenticator key](../operations/backup.md#authenticator-key) to restore them. They retain password hashes and personal data. Restoring an earlier copy can bring back personal data. Check for completed erasure requests before using a restored site.
