# Patterns and templates

Open **Patterns** on the editor rail. Search by name and select a thumbnail to preview the layout. The library includes five starter sections and four full layouts for a studio landing page, a portfolio, an article and a contact page.

The starter designs are available on blank sites too. Before publishing, replace sample photos, contact details and links such as `/studio` with your own.

## Reuse a section

1. Select a block or section on the canvas or in **Layers**.
2. Open **Patterns**, choose **Save selection** and give it a name.
3. Leave **Sync all instances** off for independent copies. Turn it on to link the selected block and future synced instances.
4. Open the saved pattern and choose **Insert pattern**, **Insert synced** or **Insert copy**.

A synced block displays its name and a notice in the inspector. By default, administrator edits to its content, layout, styling and child blocks update all linked copies in the draft, including copies in saved templates. **Detach this copy** makes the entire linked section independent, even if you selected a child.

A synced section cannot contain a second live link. Inserting a synced pattern while working inside another places the new section after the current linked section. Saving an ordinary pattern from a selection that contains linked content makes a standalone copy.

## Customize content on one copy

For a project card, you can give each copy its own title, photo and destination while keeping the same layout and button label.

1. As an administrator, select any part of a synced pattern and choose **Manage fields** in the inspector. Check **Text** for the title, **Image** for the photo and **Link destination** for the button. Choose **Save fields**.
2. Select a copy and choose **Edit content** to see just the enabled fields. **Replace** opens the media library when you have upload access. **Reset** restores a field from the shared pattern when you have access to the original.
3. Choose **Apply changes** to update this copy in one undo step. You can also edit enabled fields on the canvas or in the inspector. Text includes inline formatting, images include alt text and captions, and links include the new-tab setting.

**Insert synced** starts with the current defaults. Duplicating an existing section carries its custom values forward. Local values follow their blocks when an administrator reorders them or changes the design. A theme containing both the template and its pattern keeps the link on import. Importing only the template keeps the visible content as independent blocks.

Administrators can choose **Edit defaults** to update new copies and existing fields that still match the previous defaults. A value equal to its previous default counts as inherited. To make a field shared again, uncheck it in **Manage fields**. Confirming **Share values** replaces that field on all copies with the value from the selected copy.

Only administrators manage the shared design and library. Other users can change enabled fields on entries they can edit and keep the link. Changing anything else in the linked section detaches that copy and leaves other entries untouched. They can insert independent copies of library items available to them.

## Share headers and footers

If the page has no header or footer, open **Insert** and add **Header** at **Start of page** or **Footer** at **End of page**. Replace the sample brand, links and contact details.

As an administrator, select the top-level header or footer in **Layers**. Choose **Share header site-wide** or **Share footer site-wide** and check the number of other layouts before confirming. Plinth replaces matching sections in entries and site templates and adds missing ones. It skips Trash and [query cards](templates.md#query-cards). The rest of each page stays intact.

In **v0.1.0**, share headers and footers before creating query cards. That release also adds the shared sections to existing cards. If you see a header or footer repeated inside each result, open the card in **Site templates** and remove the extra sections before publishing.

New default pages copy the home page’s header and footer when available. Starter templates carry over the current page’s header and footer, falling back to the home page for either missing part. Saved templates use the sections they contained when saved.

## Use a complete layout

Switch to **Templates**. Administrators can choose **Save page as template** to capture the current blocks. A template copies the entire layout, including literal text and images. Use dynamic blocks such as **Post title**, **Excerpt** and **Featured image** to show the destination entry’s own content.

- **New page** opens page settings with the selected template. You can also choose a template when creating an entry.
- **Apply template** asks before replacing every block on the current page. It keeps the page title, URL and settings. **Undo** restores the previous layout.
- Templates create independent layouts. Only deliberately synced sections inside them remain linked for administrators.

## Manage and publish

Administrators can open **Site templates → Patterns and parts** on the dashboard or **Patterns → Patterns and parts** in the builder. The browser shows the saved library. Search by design name or by the name of an entry or template where a design is linked. Filters include **Headers**, **Footers**, **Synced**, **Independent patterns**, **Page templates** and synced items with **No linked copies**.

- Choose a thumbnail to open the design in the builder. You can preview it before inserting or applying it.
- Choose the linked copy count to see where a design is stored. Select a page, post or site template to open that exact block on the canvas. A second use in the same document has a number after its name. A saved page template opens in the builder’s preview dialog.
- Counts include linked blocks in entries outside the trash, site templates and saved page templates. They count stored copies, so a single header in a site template counts once even when many pages use that template. Independent copies have no link to track.
- Use the actions below a preview to rename, duplicate, export or delete it. A duplicated synced pattern starts a separate group. Duplicating a saved page template keeps its existing links to shared parts.

## Exchange a Plinth pattern

Choose **Export** to download one design as Plinth pattern JSON. On the destination site, choose **Import pattern**, select the file (up to 32 MiB), check the name and type, then confirm. **Import pattern** adds a new item to the draft and gives it a numbered name if necessary. Plinth JSON preserves block content, layout and enabled override fields for a synced design. Imported items receive fresh IDs. Linked sections in exported page templates become independent copies. Menu and query-card references are cleared to avoid linking to unrelated designs on another site. Media files, fonts and plugins are separate. Make sure the destination has the assets and blocks the design needs.

Open a saved item to rename or delete it. **Make synced** affects future linked insertions. **Stop syncing** leaves existing content in place as independent copies. Deleting a library item preserves the blocks already in use.

Edits are saved in the draft. Publish the site to release shared changes together. Publishing a single page updates only that page. Restoring an older revision keeps any conflicting version of a synced section as local content, so it cannot overwrite newer edits elsewhere.
