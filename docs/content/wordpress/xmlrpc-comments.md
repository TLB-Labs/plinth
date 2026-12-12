# Moderate comments from an XML-RPC client

Enable [XML-RPC publishing](xmlrpc.md) and publish the setting. Use the site ID, account email and an application password as the first three arguments to every method. Only editors and administrators can use these calls. Moderation changes take effect immediately, independently of the working site draft.

Plinth supports a subset of the [WordPress XML-RPC comments API](https://codex.wordpress.org/XML-RPC_WordPress_API/Comments). The table shows the remaining arguments in order.

| Method | Arguments after credentials | Result |
| --- | --- | --- |
| [wp.getComments](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_getcomments/) | Optional filter struct | Newest comments first. |
| [wp.getComment](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_getcomment/) | Comment ID | One moderation record. |
| [wp.getCommentCount](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_getcommentcount/) | Post or page ID | `approved`, `awaiting_moderation`, `spam` and `total_comments`. The total includes Spam and excludes Trash. |
| [wp.getCommentStatusList](https://developer.wordpress.org/reference/functions/get_comment_statuses/) | None | Labels for `hold`, `approve`, `spam` and `trash`. |
| [wp.editComment](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_editcomment/) | Comment ID, struct with `content`, `status` or both | Returns true. A combined change succeeds or fails together. |
| [wp.deleteComment](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_deletecomment/) | Comment ID, optional revision struct | Moves the comment to Trash and returns true. Repeating the call never permanently deletes it. |
| [wp.newComment](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_newcomment/) | Post or page ID, struct with `comment_parent` and `content` | Publishes a reply as the authenticated reviewer and returns the new integer ID. |

## Read and filter

The list accepts `number` (default 10, maximum 100), `offset` (default 0), `post_id`, `post_type` and `status`. A post type of `post` or `page` restricts results to that type in the current public release. Omit the type filter to review older records whose entries are no longer public.

The [default status filter](https://developer.wordpress.org/reference/classes/wp_comment_query/get_comment_ids/) and `all` include pending and approved comments. Use `hold` for pending, `approve` for approved, `spam` or `trash` for those queues, or `any` for every status.

Records include `comment_id`, `parent` (zero for a root), `post_id`, `post_title`, `date_created_gmt`, `status`, `type`, `author`, `content`, `link` and `plinth_revision`. IDs are decimal strings in read responses. Inputs accept integers or decimal strings. Use the same post IDs as `wp.getPost`. A comment link is present only when the thread is publicly visible. Trackbacks have type `trackback`. Verified incoming Pingbacks have type `pingback`. The adapter omits account IDs, private contact details, IP addresses, guest identifiers and source URLs for Trackbacks and Pingbacks. Treat names and content as untrusted plain text.

## Review and reply safely

Include the latest `plinth_revision` in the edit struct, or send a struct containing that field after the comment ID when moving a comment to Trash. For a reply, include the parent’s revision in the reply struct. A stale revision returns fault 409. Read the record again before retrying. Clients that omit the revision can overwrite a more recent edit.

For example, read pending comments with `{"status":"hold","number":10}`. After review, call `wp.editComment` with the selected comment ID and `{"status":"approve","plinth_revision":"value-from-read"}`. Read the approved comment again before using its new revision to reply.

Use 1–4,000 characters of plain text. To restore a trashed comment for review, set its status to `hold` before editing its text. Erased text cannot be changed. Replies require a visible, approved parent on the same public entry and must respect [discussion closure and reply depth](../publishing/discussion.md). The adapter rejects top-level submissions, identity overrides, date changes and permanent deletion. No outgoing notifications or source lookups are performed by these calls.
