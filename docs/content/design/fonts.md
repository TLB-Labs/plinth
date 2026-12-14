# Self-hosted fonts

Open **Appearance → Font library** as an administrator. Choose **Install font**, select a local WOFF2 file and enter its family name. Confirm you have permission to serve the file on the web. An installed font has a public, site-local URL.

- For a static face, enter its weight, such as 400 for regular or 700 for bold, and leave the maximum blank.
- For a variable face, enter its actual minimum and maximum weights. Values must be whole numbers from 1 to 1000.
- Choose normal or italic. Reuse the family name for another style or weight. Ranges for the same style cannot overlap. Names are case-insensitive and must differ from built-in families.

Use **Sample text** to try the installed faces. Choose a family for headings or body text under **Global styles**, or select a block and choose **Style → Font** in the visual editor. Save the draft and publish to apply the design to the live site.

## Limits and storage

Plinth accepts single-face [WOFF2](https://www.w3.org/TR/WOFF2/) files up to 4 MiB with up to 24 MiB of expanded font data. The browser checks that the file loads. The server checks the container, table directory, bounded Brotli stream and font header. Style and weight are supplied by the administrator. The importer does not infer or verify variation axes.

The site database stores the files and family information. Use a [full site backup](../operations/backup.md) to move them. JSON draft exports contain family references only. Reinstalling the same family on another site creates a different key.

Published pages use generated family keys and local font URLs. Web fonts are cached for one year. There are no third-party font requests. **Remove** deletes a face from the site library only when the family is absent from the saved draft, draft recovery copies, releases, revisions and previous extension packages. Previously cached copies may remain on visitors’ devices.

If a recovery copy needs a font, leave the family installed while you need that copy. Review [Storage and retention](../operations/limits.md#storage-and-retention) before deleting any copies. Deleting one permanently removes the option to restore that draft from Plinth.
