# Media over XML-RPC

Enable and publish the site's remote publishing setting first. Use a publishing client with the site's `/xmlrpc.php` endpoint, blog ID 1, the account email and an application password. Administrators, editors and authors can use these methods. Media URLs are public immediately, even if no post has been published using the file.

| Method | Argument after the credentials | Result |
| --- | --- | --- |
| `wp.uploadFile` or `metaWeblog.newMediaObject` | Upload struct | New attachment plus `id`, `file` and `url` aliases |
| `wp.getMediaItem` | Positive integer media ID or its decimal string | One active attachment |
| `wp.getMediaLibrary` | Optional filter struct | Array of active attachments, newest uploads first, followed by any starter images |

## Uploading

Send a plain filename including its extension in `name` and the bytes in an XML-RPC `base64` value named `bits`. Optional `type` is the file's MIME type. The extension and supplied MIME type must match the detected file. The decoded file is limited to 8 MiB, the XML request to 12 MiB. The [media library rules](../publishing/media.md) also apply, including the smaller WebVTT limit. Files cannot be fetched from a URL.

Optional Plinth text fields are `title` (up to 255 characters), `alt` (1,000), `caption` (2,000) and `description` (4,000). Without a title the library derives one from the filename.

Every upload creates a separate file. Omit `overwrite` and `post_id`, or use false and zero respectively. XML-RPC leaves uploads unattached and omits any [entry assignments](../publishing/media.md#organize-uploads-by-entry) made in the media library. Insert the returned `url` in the post's HTML. The bridge cannot overwrite or delete files.

## Reading

The library accepts `number` (1–100, default 5), `offset` (default 0), `mime_type` (for example `image/jpeg`, `image` or `image/*`) and `parent_id`. A positive parent returns an empty list. The optional Plinth `search` filter matches filenames and metadata. Trash and private usage information are excluded.

Each result includes the native integer `attachment_id`, UTC `date_created_gmt`, `parent` (0), absolute `link` and `thumbnail`, MIME `type`, title, caption, description, alternative text in `alt` and a `metadata` struct. Metadata includes the stored filename and byte count, plus image dimensions and available WebP sizes. The thumbnail falls back to the original URL when there is no smaller version.

See the WordPress references for [uploads](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/mw_newmediaobject/), [media items](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_getmediaitem/) and [library filters](https://developer.wordpress.org/reference/classes/wp_xmlrpc_server/wp_getmedialibrary/).
