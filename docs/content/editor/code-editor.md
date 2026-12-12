# Edit a layout as code

The code editor shows the current page, post or template as a JSON array of Plinth blocks. Use it to inspect exact settings or make several changes in one undo step. The same block tree drives the visual canvas and the published page.

## Open the code editor

Select a block, then choose **Code editor** from the site menu or [command palette](builder-tools.md#find-a-command-or-block). You can also press **⌘/Ctrl + Shift + Option/Alt + M**. Exit Preview first. Plinth saves pending visual edits before it opens the code editor.

![Plinth code editor showing the source for the selected heading on the home page](../images/source.jpg)

The caret starts at the selected layer. Use **Jump to layer** to find another layer from the original layout. Choose **Start of document** for the first line. **Copy all** copies the whole source, including unpublished text and links. Keep it private.

## Try an edit

1. On a blank Home page, choose **Start with a heading**, type a heading and press **Escape**. On Forma Studio, select “Spaces that inspire.” Open the code editor with the heading selected.
2. Find its `"text"` value and replace the words inside the quotes. Use `\n` for a line break within a string. Keep the existing `"id"`.
3. Choose **Format JSON** to indent the source. **Check blocks** asks the server to validate the layout against your saved draft. Neither action writes a draft or changes the live site.
4. Choose **Apply changes** to return to the canvas. **⌘/Ctrl + S** and the code editor shortcut also apply the changes. The normal draft autosave resumes. Check the result in Preview before [publishing](../publishing/publishing.md).
5. On the canvas use **Undo** to restore the entire previous layout. Inside the code editor, ordinary text undo affects only the source you are typing.

To leave without applying, use **Cancel** or Escape. Confirm that you want to discard any edits. Text in the code editor stays in the current tab until you apply it. Save a private copy before reloading or leaving the page.

## Add a block

This example shows a complete section. To add it to an existing layout, place the object between two items in the outer array, separated by commas. **Replacing the entire array replaces the layout**, including its header and footer.

```json
{
  "type": "section",
  "name": "Opening hours",
  "padding": [32, 24, 32, 24],
  "gap": 12,
  "children": [
    {
      "type": "heading",
      "level": 2,
      "text": "Visit the studio",
      "size": 42,
      "mobile": {"size": 30}
    },
    {
      "type": "paragraph",
      "text": "Saturday, 10 am to 4 pm"
    }
  ]
}
```

- Omit `id` for every new block, including its children. Plinth supplies unique IDs. Keep IDs on existing blocks so that links to layers and editorial notes still refer to them.
- Only containers such as sections and navigation hold `children`. [Responsive overrides](responsive.md) belong in `tablet` or `mobile`. Use the [block reference](blocks.md) to see how text and media work.
- For HTML, use a **Custom HTML** block with an `html` string. Plinth filters markup for display. A **Code** block displays literal code. The source editor accepts native Plinth JSON. It cannot execute scripts or read WordPress block comments as a layout.
- The page title, publishing settings, other entries and global styles are outside this array. For a complete site copy, use [backup and restore](../operations/backup.md).

## If the check fails

A JSON error can include the line and column. Check commas, brackets and double quotes. Field paths count from zero, so `blocks[1].children[0]` means the first child of the second top-level block. Correct unknown keys or mismatched value types and try **Check blocks** again.

Keep locked, linked and content-only layers unchanged and in their original positions. Use the visual controls to unlock a layer, [detach a pattern](../design/patterns.md) or [edit a protected design](builder-tools.md#protect-a-sections-design). Keep the required content or query result placeholder in a [template](../design/templates.md). Permissions and operator validation rules still apply.

If the draft changed in another tab or somebody else saved a change, the code editor keeps your text open. Copy your edits, cancel and reopen the updated layout. Reapply only your changes. Check the result before you save.
