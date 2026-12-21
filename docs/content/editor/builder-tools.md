# Navigating and editing layouts

## Find a command or block

Open the **Command palette** in the editor toolbar or press **⌘/Ctrl + K** outside a text field. Type a page title, URL slug, block name, text from a layer, or a command such as “insert gallery”. Use the arrow keys and Enter to choose a result. Escape closes the palette.

**Pages and posts** opens the entry in this editor. **Layers on this page** selects an existing block, opens its parents and puts keyboard focus on its row in Layers. **Insert blocks** adds a new block. The palette shows the navigation and creation commands available to your account.

For the full block tree, open the [code editor](code-editor.md) with **⌘/Ctrl + Shift + Option/Alt + M**. Apply a change there to return to the canvas.

## Find a keyboard shortcut

Choose **Help** on the left rail or search the command palette for **Keyboard shortcuts**. Outside a text field, press **Shift + Alt + H** on Windows or Linux, or **Control + Option + H** on Mac.

Search for an action such as “link” or type a key combination such as `Ctrl+K` or `⌘K`. The results separate editor commands, layers and writing. The same keys can do different things depending on where you are. Press Escape to close the window.

![Keyboard shortcuts in the editor with separate groups for tools and layers](../images/shortcuts.jpg)

## Set up your workspace

Open the site menu and choose **Editor preferences**, or find it in the command palette. Under **View**, select the modes you want and choose **Apply changes**.

- **Spotlight mode** dims the blocks around the current selection. Selecting a container keeps its children in focus. Selecting several layers keeps the entire selection in focus.
- **Distraction-free mode** hides the sidebars, selection outline and resize handles. Double-click text to write. Undo, redo, Preview and the command palette remain in the top bar. Choosing a command that needs a sidebar returns to the regular workspace.
- To exit, choose **Exit distraction-free** or press Escape. During inline editing, Escape ends text editing first. Outside text fields, **⌘/Ctrl + Shift + `\`** toggles distraction-free mode. Both modes are also available as commands. Preview temporarily suspends them.

Use **Blocks** to [choose which blocks appear in Insert](inserter.md). Preferences belong to your account in this browser on this site. If browser storage is unavailable, they last for the current tab until you reload. They leave published pages and content undo history unchanged.

## Move between a block and its parents

Select a block on the canvas. The path below the canvas shows the page, each containing layer and the current block. For example, choose **Hero section** in **Home → Hero section → Paragraph** to edit the whole section. Scroll the path sideways on a narrow screen.

Select the page name in the path to open **Layers** at the current block. Outside a text field, press **Shift + Alt + O** or **Control + Option + O** on Mac to do the same from the keyboard. This clears any Layers search and expands the containing sections. While writing on the canvas, press **Escape** to return to Layers. The path is hidden during multiple selection, Preview and distraction-free writing.

## Navigate Layers with the keyboard

Tab enters the tree once, even on a long page. If [Safari on Mac](https://support.apple.com/guide/safari/cpsh003/mac) skips controls, try **Option + Tab**. The focus ring shows where you are. The blue background shows which layers are selected. Moving the ring lets you explore the layout without changing the selection.

| Key | Action |
| --- | --- |
| ↑ or ↓ | Move to the previous or next visible layer. |
| → | Expand a closed layer or move to its first child. |
| ← | Collapse an open layer or move to its parent. |
| Home or End | Go to the first or last visible layer. |
| First letters of a name | Find a visible layer, such as **Columns**. |
| Enter | Select the focused layer and show it on the canvas. |
| Space | Add or remove a sibling from the selection. |
| F2 | Edit the focused layer’s text at the end of the passage. On a Mac you may need **Fn + F2**. |
| Escape while writing | Finish editing. On touch screens, **Done** in the top bar finishes the edit and keeps the canvas in view. |
| Shift + F10 | Open layer actions, including **Hide** or **Show** for that layer. |
| Option/Alt + Shift + → | **Move into previous container** appends the selection to the container immediately above it at the same level. |
| Option/Alt + Shift + ← | **Move out of container** places the selection immediately after its parent. |

For a collapsed or deeply nested block, use **⌘/Ctrl + K** and search for a few words from its text. To explore with a pointer, click the chevron beside a section to expand or collapse it. Click the eye to hide or show that layer across devices. Hidden layers remain in the tree.

Try [editing Romy Park’s biography](../tutorials/romy-park.md#practice-a-keyboard-edit) using just the keyboard.

To [nest a layer](../tutorials/romy-park.md#nest-a-layer-with-the-keyboard), press **Enter** to select the focused row. Use the shortcuts above or choose the same commands from **Layer actions**. If the previous sibling is a paragraph, use **Option/Alt + ↑** or **↓** until the selection is immediately below a section or group. A local navigation block accepts links only. Edit a shared menu under **Navigation**.

The destination opens in Layers. Focus follows the moved selection and the screen reader status reports the container and new position. Press **⌘/Ctrl + Z** to undo one move. The toolbar shows **Unsaved** until the save starts, **Saving** during the request and **Saved** on confirmation. If you see **Save failed**, keep the tab open and follow the recovery message.

## Inspect the page

Open **Document outline** in the Layers header, or find it in the command palette. Select any heading to jump to its layer. The outline uses the levels of headings and dynamic post titles in page order.

![Document outline with reading time, four counts, heading levels and the current paragraph’s path under the canvas](../images/outline.jpg)

The outline counts the body of the open document. It skips hidden layers, headers, footers and navigation.

- **Words** includes headings, captions, table cells, tab and accordion text, and transcripts. Reading time assumes 200 words per minute and rounds up.
- **Characters** includes spaces within text. A combined character such as an accented letter or a joined emoji counts once.
- **Paragraphs** counts Paragraph blocks. **Blocks** includes sections as well as their contents.

Generated lists and external media are outside the estimate. The [public word count and reading time widgets](../design/widgets.md) use searchable text, which includes image descriptions, and offer their own reading speeds.

## Review accessibility

Open **Accessibility review** from **Document outline**, the site menu or the command palette. Tab to a suggestion and press Enter to select its layer and focus the relevant control. Escape closes the review. Reopen it after edits or a change of canvas width to check again.

- **Headings** suggests a single main H1, flags empty headings and points out skipped [heading levels](https://www.w3.org/WAI/tutorials/page-structure/headings/). If there’s no heading, the suggestion opens Insert. Check whether the page template already supplies the H1. Query cards can start below H1.
- **Media and labels** prompts you to check [image alternatives](https://www.w3.org/WAI/tutorials/images/), player names and empty button or [link text](https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html). Leave alt text empty for purely decorative images. For an image that’s the only label for a link, describe where the link goes.
- **Text contrast** compares rendered solid colors in common text blocks against [WCAG AA contrast thresholds](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html). Aim for 4.5:1, or 3:1 for large text (24 CSS pixels, or about 18.67 pixels when bold). Check photos, gradients, shadows and transparency by eye or with a contrast tool. Inline links and highlights can have their own colors.

The review covers visible, editable layers on the current canvas. It leaves publishing and saved content unchanged. Check the complete page in Preview at several widths, including template content, repeated query results and interactive states. These suggestions alone cannot establish accessibility.

## Select and arrange several layers

Select one block, then **⌘/Ctrl-click** another on the canvas or in **Layers** to add or remove it. **Shift-click** selects a range from the last block you picked. The blocks must be siblings, meaning they share the same immediate parent. The blue outlines show the selected blocks on the canvas.

On touch screens, choose **Select multiple layers** in the Layers header. Tap the rows you want. You can close the drawer with the Layers button and continue tapping on the canvas. Open **Selection actions** beside the count for the available commands. Use the × beside the count or press Escape to return to a single selection.

| Action | Shortcut |
| --- | --- |
| Extend a range from a focused layer row | Shift + ↑ or ↓ |
| Group the selected layers | ⌘/Ctrl + G |
| Ungroup a section | ⌘/Ctrl + Shift + G |
| Move up or down | Option/Alt + ↑ or ↓ |
| Duplicate the selection | ⌘/Ctrl + D |
| Delete the selection | Delete or Backspace |
| Undo the last arrangement | ⌘/Ctrl + Z |

Use **Move into previous container** or **Move out of container** to move the selection together in document order. You can also drag any selected row. Drop between rows to reorder or in the middle of another section to nest. Each move, duplication, deletion, grouping or ungrouping creates one undo step. Ordinary typing and text selections keep their normal shortcuts.

Use [Transform to](blocks.md#transform-a-block) to combine adjacent text layers into a list or images into a gallery.

**Group layers** gathers the selected blocks in page order at the first selected position. Change the new section’s layout under **Style**. **Ungroup** in the layer menu removes the section and its styling, leaving its children selected in the parent. Group a selection first to copy it to another page.

Unlock protected layers before rearranging them. A synced pattern’s children stay inside their linked instance. Administrator edits inside that instance update its other copies. Detach a synced section before ungrouping it. Keep headers and footers at page level and required template slots in place.

## Work with a block

Right-click a layer or canvas block, use **Shift + F10**, or select **Layer actions** in the inspector. When a compatible type is available, [Transform to](blocks.md#transform-a-block) changes the block in place. The menu includes duplication, insertion, movement, settings, locking and deletion.

| Action | Shortcut |
| --- | --- |
| Copy block | ⌘/Ctrl + C |
| Paste block | ⌘/Ctrl + V |
| Copy styles | ⌘/Ctrl + Alt + C |
| Paste styles | ⌘/Ctrl + Alt + V |

On Mac, Alt is the Option key. While editing text, the text editor keeps its normal shortcuts, including **⌘/Ctrl + K** for links in rich text.

A copied block includes its children. To reuse it on another page, open that page through the editor and paste at the selected location. Each paste creates an independent copy, including for synced patterns. To keep linked copies, insert a synced pattern from the Patterns library.

Copy styles transfers explicitly set typography, colors, spacing, layout and mobile styles. Pasting keeps the destination’s text, images, links, heading level, visibility and other settings. Block-specific options such as gallery cropping apply only between blocks of the same type.

The block and style clipboards are separate and stay in memory in the current editor tab. Reloading or leaving the editor clears them. They do not read or write your system clipboard.

**Lock block** prevents accidental moves and deletion, including through a containing section. Individual child blocks can still be edited. Use **Unlock block** on the locked item before moving or removing it. Locks are an editing aid and do not change account permissions.

## Protect a section’s design

Select a section or group and choose **Settings → Content only → Protect design**. You can also press **Shift + F10** on its layer and choose **Protect design**. This follows the [WordPress content-only editing model](https://developer.wordpress.org/block-editor/how-to-guides/curating-the-editor-experience/block-locking/).

The inspector lists the elements in the section. Select a child to edit its text, links, captions or media. Double-click text to write on the canvas. Enter adds a line within the same block or list item. Pasted text uses the existing formatting. Links and footnotes remain available.

While protected, you can replace existing pictures, including individual gallery images and background slides. Style controls, resizing, block conversions and changes to the inner layout are unavailable. The Insert panel offers positions outside the protected section. You can still move, duplicate or remove the whole section unless another lock prevents that action.

Choose **View section** from a child, then **Edit design** to reopen the design. Nested sections keep their own protection. Undo and redo include these changes. For linked patterns, the design setting follows the existing sync rules and local field overrides stay with their instances. Like **Lock block**, this helps prevent accidental edits and leaves account permissions unchanged.
