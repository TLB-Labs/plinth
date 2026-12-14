# Move a WordPress site to Plinth

Rehearse with a copy of your content. Keep the original site available until you have checked the pages, user roles, feeds and redirects you rely on.

## Inventory the existing site

Write down the homepage, main menu, ten important URLs, custom post types and taxonomies, essential forms and any plugin-generated sections. Save screenshots at desktop and phone widths. Use the [feature comparison](parity.md) to decide which features need a replacement.

Export content with WordPress Tools → Export. Keep a separate copy of the original upload folders. If you have a block theme, keep its ZIP and any patterns you exported individually. Keep credentials and database backups outside the public web directory.

## Prepare a local destination

1. [Start Plinth](../start/quickstart.md) with the **blank** starter in a new data directory and create an owner. This avoids slug conflicts with sample pages.
2. Choose **Settings → General** to check the site name, language and time zone. Leave the public URL empty for a local rehearsal.
3. Set up the people who will own the imported content. Review [permissions](../admin/accounts.md) before assigning unpublished entries.
4. If you are merging into a working site, take a [backup](../operations/backup.md) first.

## Transfer the content

In **Tools**, select the WordPress XML file. Preview the proposed changes. Start with a small export containing a normal article, a gallery and a page with nested blocks.

- Review content type, author and taxonomy mapping. Resolve [WordPress import conflicts](transfer.md#wordpress-import-conflicts) before uploading files. Even under different parents or across different types, entries need distinct slugs. Review affected children and links, then preview again. Earlier uploads stay in **Media**.
- Choose whether to import classic or [block-theme navigation](transfer.md#navigation-menus). Imported menus start inactive. Inspect the warnings for promoted links and skipped destinations.
- [Match local originals](transfer.md#local-wordpress-originals) before you confirm. Uploading selected files gives them public URLs immediately.
- Review [comment import](transfer.md#wordpress-wxr) before enabling it. Imported comments need moderation.

Confirm the import into the working draft. Compare the content and omissions against your inventory. Review confidential drafts with the correct account.

The import keeps the destination’s home page. In [**Settings → Reading**](../publishing/publishing.md#home-and-posts-pages), select the imported front page or choose **Your latest posts**. After switching to a new static front page, move the old empty Home page to Trash if you no longer need it.

## Rebuild the design

Try [block theme conversion](theme-import.md) and [pattern JSON](../design/patterns.md#move-a-pattern-to-or-from-wordpress) for supported designs. Configure [site templates](../design/templates.md) and [menus](../design/navigation.md). Recreate custom CSS with the [style tools](../design/design.md). Review any scripts, shortcodes and plugin dependencies separately. Plinth does not execute PHP plugins.

## Verify the release

Publish on the local site. Use a signed-out browser for public checks and a different profile for each restricted role.

| Check | What to verify |
| --- | --- |
| Main pages | Titles, hierarchy, nested links, layout and images match your intent at both widths. |
| Addresses | Each important old address reaches the intended content. Arrange missing redirects at your host. |
| Readers | Search, categories, date archives, public feeds and comments work with representative content. |
| Access | Private and protected text stays out of public search, feeds, HTML and API listings. |
| Integrations | Test clients against the [REST adapter](wp-rest.md) or [XML-RPC methods](xmlrpc.md) they require. |
| Recovery | Create a new backup, restore into another directory and verify the site opens. |

Check [site health](../operations/health.md) and prepare your [HTTPS host](../operations/hosting.md). Plan how to capture any final edits made on the source before switching traffic.
