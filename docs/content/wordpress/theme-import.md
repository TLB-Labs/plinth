# Import a WordPress block theme

In **Appearance → Install theme**, choose a block theme ZIP up to 16 MiB or a standalone `theme.json` up to 512 KiB. Plinth reads [WordPress version 2](https://developer.wordpress.org/block-editor/reference-guides/theme-json-reference/theme-json-v2/) and [version 3](https://developer.wordpress.org/block-editor/reference-guides/theme-json-reference/theme-json-living/) styles. Standalone JSON stays in the browser until you install. The ZIP preview sends the archive to your own Plinth server for conversion in memory. It never executes PHP or scripts, extracts files to disk, or fetches linked assets.

1. For a ZIP, select a **Style variation** if available. Review the colors, mapped element values, defaults and skipped files or settings. Keep **Include designs** selected to store supported layouts in the package. Changing the variation resets the suggested name and ID. A file without any supported styles cannot be installed.
2. Check the suggested theme name and package ID. The ID comes from the title, folder or filename. Standalone files simply called `theme.json` without a title get the same suggestion, so choose a different ID for each distinct design. Use letters, numbers, hyphens and underscores, starting with a letter, up to 56 characters.
3. Choose **Review converted theme**. Compare with any existing package of the same ID. The converted package starts at version 1.0.0 regardless of the WordPress schema version. You can download the Plinth JSON here.
4. Choose **Install theme**, or confirm the replacement. For new themes, clear **Apply to this draft** to install without switching. Replacing a theme keeps its current activation. Only the converted Plinth package is saved. Review the draft in **Style Book** before publishing. Existing global and block overrides still take precedence.

5. Choose **Add designs** beside the installed package. Review the list of active templates and synced parts, then select **Add to draft**. Existing layouts are protected. A template that includes the entry title can repeat a heading already in your page body. Preview a real post and page before publishing. Copying a template without its matching part leaves an independent copy in the template.

## Theme archives

Keep one `theme.json` in the archive root or in a single theme folder. Plinth uses the [WordPress block theme structure](https://developer.wordpress.org/themes/core-concepts/theme-structure/) to find supported files under that folder.

| File | Conversion |
| --- | --- |
| `styles/*.json` | Up to 24 [global style variations](https://developer.wordpress.org/themes/global-settings-and-styles/style-variations/). Settings and styles inherit from the base, with arrays replaced as a unit. Each installation includes one selected style. |
| `parts/*.html` | Named synced patterns. A matching header or footer can stay linked across copied templates. |
| `templates/single.html`, `page.html`, `front-page.html` | Individual posts, pages and home layouts. A single layout requires exactly one visible Entry content block. |
| `home.html`, `archive.html`, category, tag, date, author and search templates | Collection templates. An inherited query becomes Query results, with native pagination and supported featured-image, excerpt and date choices. |
| `404.html`, matching custom types and taxonomies | Missing page and registered collection scopes. `singular.html` and `index.html` can supply fallback post and archive layouts. |

The converter keeps supported static groups, text and links. Native title, date, author, featured image and other supported dynamic blocks use the current Plinth entry. Simple menu links can flatten. Navigation references, custom empty states, query cards and comments can use Plinth defaults. Missing or duplicate required slots and incompatible layouts appear in the skipped list. Review nested parts, custom queries, unsupported blocks and WordPress pattern references manually. CSS files, script files, PHP patterns, images and fonts stay out of the package.

Archive limits are 2,000 entries, 80 HTML designs at up to 256 KiB each and 2 MiB combined, 512 KiB per JSON file, and 4 MiB of selected files after decompression. Use UTF-8 and plain relative paths. Encrypted files, symbolic links, duplicate names and ambiguous theme roots are rejected. Converted designs share a 384 KiB budget. The preview leaves the draft intact. Saving the converted theme uses the same access and version checks as other packages.

## What carries over from theme.json

- Up to 24 named palette colors and 12 two-color duotones. Use three- or six-digit hex, integer `rgb(r, g, b)`, black or white. Background and text fall back to the `base` and `contrast` swatches. Accent uses `accent`, `primary`, link color or button background, in that order, before falling back to Plinth defaults.
- Body and heading fonts, heading weight and style, and button radius. A font stack uses an available built-in or locally installed family. Generic serif maps to Georgia and generic sans-serif or system-ui to Inter. Install licensed fonts in the Font library before converting. Local font files stay on this site.
- Global type settings beyond the body family become paragraph defaults. Supported elements are heading, link, caption and button. Supported core blocks are paragraph, heading, button, navigation, quote, list and code. A mapped block value takes precedence over an element value for the same property.
- Element settings include colors, type size, weight, italic, line height, letter spacing, text transform and decoration, uniform padding, corner radius, solid border width and color. Unitless line height is a multiplier. Lengths use pixels, with 16 px per rem and the mapped size or 16 px per em.
- Local color, font family, font size and spacing [preset references](https://developer.wordpress.org/themes/global-settings-and-styles/styles/using-presets/) can use either `var:preset|color|primary` or `var(--wp--preset--color--primary)` syntax. Font and spacing presets resolve to fixed values where used.

Layout rules in the JSON, gradients, shadows, custom CSS, pseudo-classes, separate heading levels, mixed padding, fluid expressions, font files and unsupported blocks are skipped. The preview lists the first 36 skipped settings or designs.
