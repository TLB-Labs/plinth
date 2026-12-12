# Navigation menus

Open **Navigation** at `/admin/navigation` as an administrator. Create a menu or choose an existing one. A first menu starts with links from the homepage navigation. **Save menus** updates the draft. Publish the site when ready to release the changes.

## Add and arrange links

- **Add entry** links to a page, post or custom entry. The link follows permalink changes. If the entry is unavailable to the public, the published menu hides its entire branch.
- **Archive** lists categories, tags, custom taxonomy terms and custom content type archives. **Search** adds the site search page.
- **Custom link** accepts paths, anchors, web addresses, email and telephone links. These links use the supplied label and URL. Use **Add entry** for automatic visibility checks.
- Choose a parent while adding or editing a link. **Link options** includes a visible description, title attribute and space-separated relationship values such as `nofollow sponsored`. Opening a new tab adds `noopener`.

Drag to the top or bottom edge of a row to place a branch before or after it. Drop in the center to make it a child. Keyboard users can focus the grip and use Up or Down to swap sibling branches, Right to nest under the previous sibling and Left to move after the parent. The row buttons provide the same actions. A branch cannot move inside itself or extend beyond six levels. Removing a link promotes its children by one level.

## Placement and interaction

Choose **Use for primary navigation** for the site default. Each Navigation block can follow the default, select a specific menu or use its original local links. The block can override the menu’s collapse setting. Phone and tablet settings use the site’s available width, with limits of 580 and 900 pixels respectively. **Always** and **Never** keep the same layout at every width.

Parent links stay clickable. Use the adjacent button to expand or collapse a branch. Tab follows the links and buttons in order. Enter or Space operates a button, Down enters a branch and Escape closes the current level and returns focus to its button. Moving focus or clicking outside closes open menus.

Existing menus using `nested: true` retain their second level. Reordering writes an explicit zero-based depth for each item while retaining IDs and link options.
