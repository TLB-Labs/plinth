# Editing blocks in Plinth

Open **Insert** to add a block. Select the block and open **Content** for its fields. Use **Style** for typography, size and colors where available.

## Included plugin blocks

Ask an administrator to [activate a plugin](../developers/extensions.md#included-plugins) in the draft. Then find its name in **Insert** and select the block to edit it.

- [Plinth Calculator](../plugins/calculator.md) estimates service prices and material quantities with a live breakdown.
- [Plinth Charts](../plugins/charts.md) plots editable data or numbers from public entries, with an accessible data table.
- [Plinth Maps](../plugins/maps.md) turns a local plan into an interactive map with stops, directions and links.
- [Plinth Motion](../plugins/motion.md) displays an interactive model or built-in shape, with scroll, drag and reduced motion controls.
- [Plinth Forms](../plugins/forms.md) can collect messages or guide visitors through a set of questions without saving their answers.

## Text and links

Double-click a heading, paragraph, pullquote, verse, details body or the text in **Media & text** to place the caret where you clicked. From [Layers](builder-tools.md#navigate-layers-with-the-keyboard), press **F2** to start at the end of the text. Press **⌘/Ctrl + A** to select the whole passage, or drag across a few words to format them.

The toolbar offers bold, italic, underline, strikethrough, highlight, inline code, subscript, superscript, links and clear formatting. Use subscript for a formula such as H₂O and superscript for an exponent such as x². Choosing one replaces the other on the selected characters.

- Press **⌘/Ctrl + B**, **I**, **U** or **K** for bold, italic, underline or a link. Tab moves from the text selection into the toolbar. Move between buttons with the arrow keys and press Enter to apply.
- Type `[[` while writing to link to an existing page or post. Start typing its title, then pick a suggestion with the arrow keys and Enter. Plinth replaces the brackets with the linked title. Escape keeps the brackets as plain text. You can also press **⌘/Ctrl + K** with no text selected to insert a link at the caret.
- Press **⌘/Ctrl + Shift + K** with the caret in a link to remove the link and keep the words. With text selected, the shortcut removes linking from that selection.
- Search for a public page or post by title or path. Use ↑ or ↓ followed by Enter to pick a match, choose whether to **Open in new tab**, then apply the link. You can also enter a path such as `/studio`, an anchor such as `#contact`, HTTP(S), email or telephone URLs. Select linked text and open **Link** again to edit or remove it. Link and button blocks have the same search in **Content → Link**.
- In a paragraph or heading, press **Enter** to continue in a new paragraph. A selection is replaced by the break. Links and inline formatting follow the words on each side. At the start of a passage, Enter adds an empty paragraph above it and keeps the original heading or paragraph intact.
- **Shift + Enter** starts a new line inside the block. Enter also stays inside verse, pullquotes, details, media text, locked layers and synced patterns.
- Press **Backspace** at the beginning or **Delete** at the end to join adjacent paragraphs and headings in the same container. Joining keeps the first block’s styling unless it’s an empty, unanchored line. It never removes an explicit anchor, crosses a hidden or locked block, or joins synced or dynamically bound text.
- Press **⌘/Ctrl + Z** to undo a split or join and restore the previous caret or selection. Add **Shift** to redo. Escape leaves text editing.
- The **Content** text field edits the underlying plain text. On the canvas, pasting supported HTML keeps inline links, bold, italics, underline, strikethrough, highlighting, inline code, subscript and superscript. Pasting over a whole paragraph can create separate headings, paragraphs, quotes, lists, code, preformatted text and separators. In a partial selection the pasted lines stay in the same block. An embed URL pasted into an empty paragraph still creates an embed.
- For a list from Word or Google Docs, double-click a paragraph on the canvas, select all its text and paste. Check the bold and italic words and the list items. Plinth recognises common clipboard formats, including Word paragraphs with bullet or number markers. If the layout needs work, **⌘/Ctrl + Z** undoes the whole paste. Use **⌘/Ctrl + Shift + V** to paste plain text.
- Formatting is stored separately from the words. If conversion fails or you continue typing before it finishes, the pasted plain text remains. Raw HTML and scripts are never inserted into the editable page.

## Transform a block

Select a block and click its name at the top of the inspector, or right-click and choose **Transform to**. Use ↑ or ↓ and Enter to choose a type. Escape cancels. The layer keeps its position, name, anchor and explicit styles, including mobile overrides. Each transformation is one undo step.

![Transform menu for a selected paragraph, with heading, list, pullquote and other choices](../images/transform.jpg)

- Switch between **Paragraph**, **Heading**, **List**, **Ordered list**, **Pullquote**, **Verse** and **Details**. Formatting, links and footnotes follow the words. A disclosure summary or quote attribution becomes a separate line when you switch away. When you create a disclosure, edit its summary under **Content**. **Code** and **Preformatted** are available for plain text without inline marks.
- Select a paragraph or heading in **Layers**. If you’re writing on the canvas, press **Escape** to return there. Use **Shift + Alt + 1–6** on Windows or Linux, or **Control + Option + 1–6** on Mac, to choose H1 through H6. Use **0** with the same keys to return to a paragraph. Choosing **Heading** from the menu starts at H2. Adjust the size separately in **Style**.
- Change an **Image** to **Gallery** or **Media & text**. Change **Media & text** back once its text is empty. A gallery can split into individual images. Captions, alternative text, photo controls and links stay with each picture.
- Switch between **Button** and **Link** to keep the same destination, or between **Accordion** and **Tabs** to reuse the same panels.

To combine blocks, [select adjacent layers](builder-tools.md#select-and-arrange-several-layers) in one container. Turn headings and paragraphs into one list, or images into one gallery. The result uses the first layer’s identity and block styles. Each line becomes a list item. Undo restores the original layers and selection.

If **Transform to** is missing, check for a lock, a linked pattern, content-only protection, a dynamic field or a navigation link. When combining several layers, the later ones need to have the same visibility as the first and no custom names, anchors or CSS classes. Some types have no matching alternative.

## Footnotes

Double-click a passage, select the words to cite, then choose **Footnote** in the toolbar. To reach it by keyboard, press **Tab**, use the arrow keys and press **Enter**. You can also place the caret after a word and press **Ctrl + Alt + F** or **⌘ + Option + F** on Mac. Use the toolbar if your keyboard types a character with those keys. Enter the note, optionally add a source link, and save. Notes are plain text. The first citation adds a **Footnotes** block before the footer.

- Select a superscript number or a note in the list to edit or delete it. You can also focus a superscript and press Backspace or Delete. Deleting the final referenced character removes its note. Undo restores both.
- Move the Footnotes block in Layers and adjust its typography, spacing or border in Style. The first visible Footnotes block displays the notes in reading order. Reordering the source passages renumbers them automatically.
- Removing the Footnotes block keeps the annotations and leaves the numbers unlinked. Choose **Insert → Text → Footnotes** to restore the list and its links.
- In Preview or on the published page, follow a number to its note and use **↩** to return. Each part of a split entry, template and repeated query card has its own numbering and link targets. A synced pattern’s text overrides include its notes.

The native [draft JSON export](../operations/transfer.md) retains editable annotations. Importing HTML does not turn arbitrary superscripts into editable annotations.

## Writing shortcuts

Type a prefix at the start of an unlocked paragraph, then press Space. Keep typing on the canvas. Undo immediately to restore the typed prefix.

| Prefix | Result |
| --- | --- |
| `#` through `######` | Heading levels 1 through 6 |
| `>` | Pullquote |
| `-`, `*` or `+` | Bulleted list |
| `1.` or `1)` | Numbered list. Starting with `3.` begins at 3. |

A slash on an empty paragraph or line opens the [block inserter](inserter.md).

### Lists

Double-click a list item to edit it. Select words for the same formatting and link controls as a paragraph. **Alt + F10** focuses the toolbar. Use the arrow keys to move between buttons and Escape to return to the item.

- Press **Tab** to nest an item under its previous sibling, or **Shift + Tab** to move it out one level. The toolbar’s indent and outdent buttons do the same thing. Children move with their parent.
- **Enter** splits the item, and **Shift + Enter** adds a line inside it. Enter on an empty nested item moves it out one level. Enter on an empty final top-level item continues in a paragraph unless the list is locked or synced.
- **Backspace** at the start of a nested item outdents it. At the start of a later top-level item it joins the preceding item. **Delete** at the end joins the following item. Undo restores the previous item and selection.
- In **Content**, use one line per item and two leading spaces per level. Choose bullets or numbers for the whole list. The starting number applies to the outer list. Nested numbered lists start at one. Pasted or imported sublists inherit the outer list’s style.

## Content and layout

| Block | Editing controls |
| --- | --- |
| List and ordered list | Format, nest and split [list items](#lists) on the canvas. Set the list style and starting number in Content. Turn on [checklist progress](checklists.md) to let visitors tick each step. |
| [Cookie details](#cookie-details) | Show categories, services and policy links from the site’s privacy settings. |
| [Reading preferences](reading.md) | Give readers text size and contrast controls with optional device memory. |
| Post list | Choose results, a layout and navigation. Let visitors [search and sort this list](../design/templates.md#filter-a-post-list). |
| Details | Set a summary, body and initial open state. Visitors can expand or collapse each disclosure. |
| Pullquote | Write the quotation and an optional source. |
| Verse / Poetry | Preserve line breaks, indentation and spaces while styling individual words. |
| Code and preformatted | Enter literal text, including line breaks and indentation. Code is displayed without executing it. In **Code → Content**, turn on **Show copy button** to let visitors copy the snippet. Test it in Preview. When clipboard access is unavailable, Plinth selects the text for manual copying. |
| Separator and spacer | Choose a line style, weight and color or set the height of an empty gap. |
| [Table](#tables) | Compare items, align columns and mark the first and last rows as a header and footer. |

### Cookie details

Open a page in the builder and choose **Insert → Site → Cookie details**. Add a heading and your own introduction above it. The block lists each category and its services, including any storage, retention and policy details you supplied. Edit these under [**Settings → Privacy**](../admin/consent.md) so the banner and the page use the same wording.

Publish the site to release changes to the privacy settings. On the published page, **Cookie settings** lets visitors reopen their choices. To change the wording on this page, select the block and set **Content → Cookie settings button**. Leave it blank to use the default in the site's language. With JavaScript off, the descriptions and links remain readable. When consent is off, only the builder shows a setup hint.

## Tables

Use **Insert → Table** to compare values such as project areas or opening hours. For arranging content side by side, use [Grid](grid.md).

1. In **Content**, give the table a caption. Double-click a cell to type on the canvas, or use the input grid in the inspector. Press Tab to move between inputs.
2. Select a cell in either view. The row and column numbers below the grid identify what the controls affect. Insert a row above or below, or a column before or after. The new cells start empty.
3. To align numbers down the right edge, select a numeric cell and set **Column alignment** to **Right**. Use **Inherit** to follow the table’s alignment under **Style → Typography**. Other columns keep their settings.
4. Enable **Header row** for column headings and **Footer row** for totals. They use the first and last rows, so add the rows you need before switching these on. A single row can have only one of these roles.
5. Use **Striped rows** for alternating backgrounds and **Equal column widths** for even spacing. Check the table in Mobile preview. Wide tables scroll horizontally.

![Project areas in a table with a right-aligned numeric column and a total in the footer](../images/table.jpg)

The bin beside a row or column number removes that entire row or column. **Undo** restores the data and alignment. You must keep at least one row and one column. In a [content-only section](builder-tools.md#protect-a-sections-design), you can change cell text and the caption. The design and table structure stay fixed.

## Tabs and accordions

**Tabs** shows one panel at a time. Give the group an accessible label, such as “Project stages”. Visitors can move between tabs with the left and right arrows or jump to the first or last tab with Home and End.

**Accordion** lets visitors open or close a section by clicking its heading or pressing Enter or Space. Choose **Allow multiple open** to let visitors compare several answers. Choose **All closed** under **Initially open** to collapse the group on load.

In either block, edit titles and multiline text under **Content**. Use the arrows to reorder panels, the bin to remove one, or the add button for another. The group keeps at least one panel. Selecting a field reveals its panel on the canvas. **Initially open** controls which panel appears when visitors arrive. You can also double-click a visible panel’s body to edit it directly.

## Icons and links

**Icon** uses a local library of symbols. Pick one, then set its size and color under **Style**. Leave the label and link empty for a decorative icon. For a meaningful icon, enter an accessible label. If the icon is a link, describe its destination in that label.

**Social icons** lets you choose a network, enter its destination and optionally replace its name. Use **Show text labels** to display names alongside the symbols. You can add, remove or reorder links. Dim symbols indicate missing or unsupported destinations. Those entries are omitted from published pages.

Both blocks accept the same link formats as rich text. For an external site, type the full address, such as `https://example.org`. Plinth leaves the text you typed in place when a link needs correction. For local destinations, use a path like `/about/team` or an anchor like `#contact`. **Open in new tab** opens links independently of the current page.

## Math

Enter a formula under **Content** without surrounding dollar signs. Plinth builds native MathML using a small set of TeX commands. For example, `x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}` displays the quadratic formula.

| Notation | Examples |
| --- | --- |
| Subscripts and powers | `x_i`, `a_{n+1}`, `x_i^2` |
| Fractions and roots | `\frac{1}{2}`, `\sqrt{x}`, `\sqrt[3]{y}` |
| Greek letters and operators | `\alpha`, `\pi`, `\Delta`, `\times`, `\leq`, `\infty`, `\sum_{i=1}^{n}`, `\int` |
| Functions and text | `\sin(x)`, `\log(x)`, `\text{Area}` |

Use braces to group expressions. The editor accepts 2,048 characters and up to 32 nested groups. Incomplete formulas and unsupported commands show as literal text, with a notice in the inspector. Custom macros, packages and HTML commands are unsupported.

If an equation is wider than its column, visitors can press **Tab** to focus it, then use the **Left** and **Right** arrow keys to scroll across it.

## Images, files and video

- **Image** supports alternative text and a caption. **Gallery** lets you add, reorder, replace and remove images and adjust their text, [individual photo spans, responsive layout, cropping, gaps and duotone filters](photos.md). **Media & text** puts an image alongside the copy and stacks the pair on narrow screens.
- **Audio**, **Video** and **PDF file** use the media library. Audio and video have native playback controls. A PDF can open as a link or download with a custom label.
- **Playlist** uses local MP3, WAV, OGG or M4A files. Choose **Add tracks** to select files in order, edit the track titles and artists, then reorder, replace or remove tracks. Playback starts when a visitor chooses a track or presses Play. Clicking the current track pauses or resumes it. Playback advances to the next track and stops after the last one. File support depends on the visitor’s browser.
- **Embed** can link to a local public entry or show YouTube, Vimeo, Spotify and SoundCloud players. The reader chooses when to load a [supported provider](embeds.md). Autoplay is disabled. Give the player a descriptive title and add a caption if needed.
- Empty media and unsupported embeds are omitted from published pages. Select **Preview** to try playback controls.

### Drop or paste images

If you can upload media, drag files from your computer onto the canvas. The label shows where they’ll go. Drop near a block’s top or bottom edge to insert before or after it, or in the middle of a section to add them inside. Drop a single file on the center of an **Image** to replace its picture and keep its styling. Drop files on the center of a **Gallery** to append them.

To insert from the clipboard, select a layer, leave text editing and press **⌘/Ctrl + V**. One image creates an **Image** block and several create a **Gallery** in file order. Paste adds the block after the selected layer or inside a selected section. A freshly copied Plinth block takes priority until you switch apps or copy something else. Locked layers, bound images and shared designs without an editable image or gallery field don’t accept drops.

Choose up to 500 JPEG, PNG, GIF, WebP or still AVIF files, each up to 8 MiB and 64 megapixels. For larger photos, open **Media → Prepare photos**. Press **Esc** or choose **Cancel** during upload. Changing pages or selection also cancels the edit. A failed or cancelled batch leaves the page unchanged. **Undo** reverses the whole successful edit in one step. Completed uploads stay in Media and have public URLs, even after cancellation or undo.

### Player settings

Select **Audio** or **Video** and open **Content**. Give the player an accessible name. **Caption** adds a visible description below the player. On video, **Choose poster** adds a library image before playback. Plinth uses its 1,200-pixel copy when available.

Native playback controls remain available. Playback never starts automatically. **Preload** defaults to **None**. **Metadata** asks for information such as duration, while **Auto** may download the full file even if the visitor never plays it. **Loop** repeats the recording. **Start muted** leaves the sound off until the listener unmutes it. **Play inline** asks supported mobile browsers to play video within the page.

### Text tracks and transcripts

1. Choose **Add WebVTT track** to select or upload a [timed text file](../publishing/media.md#captions-and-subtitles). Give it a short label and a language tag such as `en-GB` or `fr`.
2. Choose **Captions** for speech and sound cues, **Subtitles** for dialogue or translations, or **Descriptions** for visual information. Use a distinct label for each track of the same type and language. Mark at most one default. Browser preferences can override this choice.
3. Add a plain-text **Transcript**, especially for audio. Browser support for audio text tracks and descriptions varies. Visitors can expand the transcript or download the text tracks without playing the file.
4. Use Preview to check the controls and timing. Replacing a recording keeps its poster and text tracks. Replacing a WebVTT file keeps its label, type, language and default setting.

## Stored text

To inspect these values on a page, open the [code editor](code-editor.md). The `text` property remains a plain string. Optional `marks` describe half-open ranges using JavaScript string offsets. For example, the following paragraph links the word “studio” and sets it in bold.

```json
{
  "type": "paragraph",
  "text": "Visit the studio",
  "marks": [
    {"type": "bold", "start": 10, "end": 16},
    {"type": "link", "start": 10, "end": 16, "href": "/studio"}
  ]
}
```

The allowed mark types are `bold`, `italic`, `underline`, `strike`, `highlight`, `code`, `subscript`, `superscript`, `link` and `footnote`. A footnote spans one non-whitespace character and stores its text in `note` with an optional source `url`. The same renderer escapes text and generates the markup for both the editor and published pages.
