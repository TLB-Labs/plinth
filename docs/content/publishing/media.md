# Media library

The library, editor picker, photo preparation and image editor follow your dashboard language (English, French, Spanish or German). File names, titles, captions, descriptions and alternative text stay as entered. Your browser or operating system controls the language of native file choosers and playback controls.

The blank starter has an empty library. The three photographs shown below come with Forma Studio.

![A grid of starter photographs in the media library](../images/media.jpg)

Open **Media library** at `/admin/media`. Upload one or more files, then filter by file type or upload month (UTC) and choose grid or list view. Search includes file names, titles, alternative text, captions and descriptions. Each page shows up to 24 items. The editor’s picker filters files by the selected block’s media type.

On a [network site](../admin/network.md#set-media-limits), the library and picker show any upload category restrictions and remaining storage. These limits apply to new files, including edited copies. You can keep using existing files. Moving a file to Trash preserves its public URL and still counts toward storage. Ask the primary network owner to adjust the limits if needed.

Open a file to preview it, copy its public URL or edit its details. Administrators and editors can save metadata and manage Trash. Metadata supplies defaults when inserting media. Existing blocks keep their own text.

## Organize uploads by entry

Check the complete address beside the title in **Attached to**. Two pages named Team might be at `/about/team` and `/careers/team`. The attachment follows the entry even when its path changes.

Administrators and editors can open an upload, choose a saved page, post or custom entry under **Attached to**, then select **Save changes**. Choose **Unattached** to detach it. Filter by entry or **Unattached** in the library. Starter images are excluded from these filters.

![File details with the Attached to field set to Studio](../images/media-attachment.jpg)

Each upload can have one assignment. Assigning it does not insert the file, change its URL or affect where it can be reused. Uploads and edited copies start unattached. Inserting a file or editing its text does not change the assignment. A file can be **Unattached** and still appear on many pages.

Moving a file to Trash preserves its assignment. Restore it before making changes. If its entry is trashed or removed, the assignment stays as **Unavailable entry** until you detach it, assign another entry or restore the original entry. Refresh the library to see changes made elsewhere. If someone changes the assignment while you edit it, refresh and review their change before saving yours.

## Check file usage

Administrators and editors can open **File usage** in a file’s details to compare its saved draft and latest release references. Entries identify uses such as featured images, gallery items, video posters, text tracks and backgrounds. For an installed project plugin, a saved block’s declared image and model fields appear as **Image** and **3D model**. Site templates, patterns, navigation menus, settings and installed packages appear when they reference a file. Links open the saved draft or management screen when your role can access it. Trashed entries link to the content Trash. Editors see a general indication when a profile picture uses the file.

**Latest release only** means the saved draft no longer has that reference or the entry has changed. A release can contain private, scheduled or inactive material, so inclusion does not imply public visibility. Check the saved draft and publish your changes to update the release.

**Unused** finds uploads with no references in the saved draft, latest release or profile pictures. Draft recovery copies, earlier releases, revisions and previous packages can still prevent permanent deletion. Trash keeps existing URLs working. The checks look for stored file paths, including links in text. They cannot detect external sites using a file or edits that have not been saved. Starter images are excluded from the date and unused filters.

In **Trash**, an administrator can open a file and expand **References blocking deletion**. Each record identifies the draft version, release number, revision number and page ID, previous package and version, or profile account ID. A draft recovery copy shows its copy number, draft version and date. Editors see only a general indication that a recovery copy uses the file. Releases and revisions include their recorded dates when available. A path such as `pages[0].children[1].src` points to the second block on the first page. A position such as `[#0]` hides a custom field name. The list omits surrounding text and email addresses. Compare the record numbers with [Tools → Storage and retention](../operations/limits.md#storage-and-retention) before deciding which history to keep. Deleting a recovery copy permanently removes the option to restore that draft from Plinth. Leave the file in Trash if you need to keep the copy.

Choose **Bulk select**, then select individual uploads or **Select page**. Selections carry across pages until you change a filter, search or cancel. Move up to 500 uploads to Trash together, or open Trash to restore a selection. A stale selection cancels the entire operation. Permanent deletion is available only for individual files.

In **Edit image**, drag a corner or edge handle to crop and drag inside the frame to move it. With the frame focused, use the arrow keys to move one pixel at a time and Shift + arrows to resize. You can also enter exact left, top, width and height values in original pixels.

Choosing an **Aspect ratio** starts a centered crop and links width and height. **Original** uses the source proportions. **Free** unlocks the current frame. **Reset** clears the crop, rotation, flips and output sizing.

The frame stays on the original image. The smaller preview shows the rotated or flipped result. Set **Output width** after resizing or rotating. Height follows the resulting proportions. **Save a copy** creates a new WebP (PNG if the browser lacks WebP export), leaving the original and its metadata intact. Animated images become stills. Insert the copy with the picker to change an existing page.

| Type | Formats | Maximum per file |
| --- | --- | --- |
| Image | JPEG, PNG, GIF, WebP, still AVIF | 8 MiB and 64 megapixels |
| Audio | MP3, WAV, Ogg Vorbis/Opus, M4A | 64 MiB |
| Video | MP4, WebM | 128 MiB |
| Document | PDF | 32 MiB |
| Text track | UTF-8 WebVTT | 256 KiB |
| 3D model | Self-contained static GLB 2.0 | 16 MiB |

The server checks file signatures from a bounded header. Sharp verifies AVIF dimensions, AV1 encoding and decoding. Animated AVIF sequences and HEIC files are rejected. Use GIF or animated WebP for animation. Plinth does not scan files for malware. Playback depends on browser codec support. Image editing is limited to 8,192 pixels per side and 32 megapixels per copy.

## Captions and subtitles

Choose **Text tracks** in the library’s file type filter. Upload a UTF-8 `.vtt` file or use **Add WebVTT track** in an [audio or video block](../editor/blocks.md#images-files-and-video). These files have public URLs like other uploads. Review their contents before uploading. They use the same usage checks, Trash and backups as media files.

For example, save the following as `English.vtt`.

```text
WEBVTT

00:00.000 --> 00:02.500
[Waves breaking]

00:02.500 --> 00:05.000
Welcome to the studio.
```

Start with a `WEBVTT` header and a blank line. Separate cues with blank lines. Use minutes and seconds or hours, minutes and seconds, with three decimal places. Start times must be in order. Each cue needs an end later than its start and nonempty text. Optional cue identifiers, NOTE comments, basic positioning and simple bold, italic, underline and ruby tags are supported. Omit STYLE and REGION sections, scripts, voice and class tags and other markup. Convert SRT to WebVTT before uploading.

## Add a 3D model

Choose **3D models** in the media library and upload a `.glb` file. Select it from [Plinth Motion](../plugins/motion.md#use-a-local-model) to preview the scene. The library offers a download link. Public file URLs work even if you deactivate the block or move the model to Trash. The same quota, usage and backup rules apply as for other uploads.

Use one scene with embedded geometry and textures. Models that require external resources, compressed meshes or animations are rejected. Check the [model limits](../plugins/motion.md#use-a-local-model) before exporting. On a network site the owner can turn off this upload category.

## Add images or tracks in order

Select a Gallery or Playlist block in the builder and open **Media**, or use **Add images** or **Add tracks** in the Content panel. Click a file or press Space or Enter to select it. **Select page** appends unselected results in their current order. Selection numbers stay with each file across searches, pages and grid or list views. Selecting a file twice removes it. Choosing it again places it last.

Drag the selected items into order or use the **Move earlier**, **Move later** and **Remove** buttons. **Clear** empties this selection. Successful uploads of the matching type join the end of the selection in upload order. The picker accepts up to 500 selections per operation. Any extra uploads remain in Media.

**Add to gallery** or **Add to playlist** appends the selected set in one undoable edit. Existing items stay in place. Images inherit the library alternative text and caption. Tracks start with the library title or filename. **Replace image** and **Replace audio** still change only one slot. Close the picker or press Escape to discard the selection. Already uploaded files stay in the library.

## Prepare photos before uploading

**Upload files** still sends the files you select immediately, unchanged. To resize or compress first, choose **Prepare photos** in Media library or the builder’s image picker.

1. Choose up to eight still JPEG, PNG or WebP files. Source limits are 32 MiB per file, 96 MiB per batch, 32 megapixels and 12,000 pixels per side.
2. Set a maximum width from 1 to 4,096 pixels. Choose WebP or JPEG and a quality percentage, or lossless PNG. **Prepare copies** processes one file at a time on your device. It respects orientation and aspect ratio and never enlarges a photo. Copies must fit 12 megapixels, 8,192 pixels in height and the normal 8 MiB upload limit.
3. Compare dimensions and sizes. For each file choose **Prepared copy**, **Original** if eligible, or **Skip**. Changing the settings clears the previous results. Preparing copies can change colors and discard metadata. Keep your originals separately.
4. Choose **Upload selection** to send only the selected versions. Each upload receives a new public URL. Closing the preparation dialog discards local results without uploading anything. **Stop after this file** leaves completed uploads in the library.

Transparent output requires PNG or WebP. GIFs, animated PNGs and animated WebP files can be sent as originals only. Use **Upload files** for still AVIF. A browser without the required decoding or export support may offer only the original. Files with unrecognized headers, including unusually large metadata before image data, may be skipped. Plinth never sends a substitute format automatically.

## Responsive images

Static JPEG, PNG, WebP and AVIF uploads keep their original bytes. Plinth prepares smaller WebP images at 240, 480, 768, 1,200, 1,600 and 2,048 pixels wide when the original is wider. Resized images honor rotation metadata. Each size is limited to 6 megapixels and 8,192 pixels in height. GIFs, animated images and images no wider than 240 pixels keep their original delivery.

**File details → Responsive sizes** lists the dimensions and links for available sizes. **Copy URL** always copies the original. The grid and list use small thumbnails. Published images include intrinsic dimensions and, where applicable, a list of candidate files so the browser can select a suitable width. Existing files, starter images and restored originals build their cached sizes on first use. The first request can take longer. If an older image cannot be resized, its original URL remains available.

Plinth loads the first image in the header eagerly, including a **Site logo**. It gives the lead image in the main content a high fetch priority. Width hints use the block settings, including grid columns, spans and width limits at each breakpoint. Later images and repeated query cards load lazily. Supporting browsers use their actual display width to pick a file.

Check the [selected images](../operations/performance.md#workshop-images) on the published site, especially if your theme changes column widths with CSS. Upload a source large enough for the widest layout. See [section covers](../editor/photos.md#section-covers) for how cropped photos are sized.

Install dependencies with the platform-specific optional packages enabled for Sharp. No remote resizing service is involved.

## Storage and deletion

Back up the SQLite database and its adjacent `uploads/` directory together. The [backup command](../operations/backup.md) includes originals and omits the regenerable `uploads/.sizes/` cache. Startup indexes existing uploads. Sites created with the studio starter also index the bundled photographs. Each new file gets its own immutable public URL. Uploads are public to anyone who knows the URL, including before publishing and while in Trash. Trash removes items from pickers. Restore returns them to the library.

Permanent deletion removes the original and its local cached sizes. It requires a trashed upload with no URL references in the stored draft, recovery copies, saved releases, revisions, previous extension packages or profile pictures. Starter images cannot be deleted. Plinth cannot check links on other sites or in unsaved edits. Previously cached copies may remain available.

If an original has gone missing, **Restore** in Trash only returns the record to the library. Ask the operator to [recover referenced originals](../operations/backup.md#repair-missing-originals) at the same URLs. For an unreferenced file you no longer need, move it to Trash and choose **Delete permanently** to remove the record even if the original is already gone.

## HTTP interface

When requesting `parents=1`, use each choice’s `path` for the full display address and `id` for the attachment. The `slug` is only the final name.

The editor sends one raw file per `POST /api/uploads?name=...` request. The name is optional. The response includes `src` and the library record. Public `GET` and `HEAD /uploads/<filename>` support single byte ranges.

- `GET /api/media` takes optional `q`, `kind` (image, video, audio, document, track or model), `page` (one-based), `trash=1` and `month=YYYY-MM`. It returns `items`, `total`, `page` and `pages`. Add `months=1` to include available upload months.
- Editors and administrators can request `attachments=1` for each upload’s `attachedTo` value and `parents=1` for available entries. Filter by `attachedTo=<entry-id>` or use `attachedTo=` for unattached uploads. They can also filter with `unused=1`, fetch `GET /api/media/<id>/usage` for sources and entries, and send `POST /api/media/bulk` with `{"ids":[1,2],"action":"trash"}` or action `restore`.
- Only administrators checking a file in Trash receive the `blockers` list in the usage response. Each item includes a `kind`, the record identifiers and the matching field paths in `locations`.
- `GET /api/media/<id>` returns one record. Image records include a `variants` array with `src`, `width` and `height` for each smaller image. POST to the same URL with JSON fields `title`, `alt`, `caption` and `description` to save its details. To change an active upload’s assignment, include both `previousAttachment` and `attachedTo` as entry IDs. Use an empty string for an unassigned value.
- POST to `/api/media/<id>/trash` or `/api/media/<id>/restore`. DELETE at `/api/media/<id>` permanently removes an eligible file.

API writes use the same origin and `X-Plinth: editor` header as the rest of the editor.
