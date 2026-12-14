# Navigation menus

Open **Navigation** at `/admin/navigation` as an administrator. When you first open this screen, Plinth prepares **Main navigation** from the first Navigation block on the home page. On a blank site the menu starts empty. Choose **New menu** if you need a separate set of links.

## Show a menu on a blank site

1. In **Main navigation**, choose **Add entry**, select **Home** and choose **Save link**. Repeat for each destination.
2. Under **Placement**, select **Use for primary navigation** and choose **Save menus**. This saves the links in the draft.
3. Open Home in the visual builder. Choose **Insert**, set **Block placement** to **Start of page** and insert **Navigation**. In **Content → Menu**, leave **Navigation links** set to **Site default**.
4. Repeat on any other pages that need the menu, or place a Navigation block in a [shared header](patterns.md#share-headers-and-footers). **Preview** the result on desktop and mobile, then choose **Publish → Publish site** to release the menu and the pages together.

## Add and arrange links

- **Add entry** links to a page, post or custom entry. The link follows permalink changes. If the entry is unavailable to the public, the published menu hides its entire branch.
- **Archive** lists categories, tags, custom taxonomy terms and custom content type archives. **Search** adds the site search page.
- **Custom link** accepts paths, anchors, web addresses, email and telephone links. These links use the supplied label and URL. Use **Add entry** for automatic visibility checks.
- Choose a parent while adding or editing a link. **Link options** includes a visible description, title attribute and space-separated relationship values such as `nofollow sponsored`. Opening a new tab adds `noopener`.

Drag to the top or bottom edge of a row to place a branch before or after it. Drop in the center to make it a child. Keyboard users can focus the grip and use Up or Down to swap sibling branches, Right to nest under the previous sibling and Left to move after the parent. The row buttons provide the same actions. A branch cannot move inside itself or extend beyond six levels. Removing a link promotes its children by one level.

## Jump to a section

Give the destination block a unique anchor such as `tour`. For a link on the same page, use `#tour`. From another page, put the page path before the anchor, for example `/about#tour` or `/#tour` for Home. Test both links in **Preview**. The canvas scrolls to the section and the theme’s `:target` rules apply. Exiting Preview clears the fragment from the editor address.

## Placement and interaction

Place the Navigation block inside a **Header** at the start of the page or template. Visitors can then press **Tab** and activate **Skip to content** to move past the menu. A standalone Navigation block in the body remains part of the main content.

The published `.site` wrapper contains the leading header, one `main` landmark and the trailing footer. The sections keep their block classes. If your theme uses `main.site`, target `.site` for the whole page or `.site > main` for its content. A direct-child selector for top-level content blocks now uses `.site > main > .node`.

Choose **Use for primary navigation** for the site default. Each Navigation block can follow the default, select a specific menu or use its original local links. The block can override the menu’s collapse setting. Phone and tablet settings use the site’s available width, with limits of 580 and 900 pixels respectively. **Always** and **Never** keep the same layout at every width.

To let visitors type a query inside the menu, select **Include a search form** under **Placement**. The form appears after the links in every Navigation block using this menu. On phones the menu stays open as visitors type. The form searches all public content. To search a single content type, place a [Search block](templates.md) on the page.

Parent links stay clickable. Use the adjacent button to expand or collapse a branch. Tab follows the links and controls in order. Enter or Space operates a button, Down enters a branch and Escape closes the current level and returns focus to its button. Moving focus or clicking outside closes open menus.

Existing menus using `nested: true` retain their second level. Reordering writes an explicit zero-based depth for each item while retaining IDs and link options.
