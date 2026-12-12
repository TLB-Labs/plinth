# A guide to Plinth terms

The same content can appear on the canvas, in the dashboard and in a published site. These terms explain which part you are changing.

## Design

| Term | Meaning |
| --- | --- |
| Block | A single editable element, such as a paragraph, a gallery or a list of posts. |
| Layer | The item you select in the builder’s hierarchy. Layers show how blocks fit inside one another. |
| Section | A container for other blocks. Use it to set a background or arrange a row, stack or grid. |
| Inspector | The panel with **Style**, **Content** and **Settings** controls for your selection. |
| Breakpoint | A width at which the active style rules change. See [responsive design](../editor/responsive.md). |
| Pattern | A reusable block or section. Insert a copy for independent editing or use a synced pattern to share changes. |
| Template | A layout. A saved page template supplies an initial copy. An active [site template](../design/templates.md) wraps matching entries when Plinth renders them. |
| Content binding | A connection from a design element to a field. For instance, a heading can display the title of the current entry. |
| Theme | The site’s visual defaults. Global styles and individual block settings can override them. |

## Content

| Term | Meaning |
| --- | --- |
| Entry | A page, post or item in a custom collection. |
| Slug | The short name used to construct a URL, such as `visit` in `/visit`. |
| Permalink | An entry’s public address. Parent pages or a custom URL structure can supply more than the slug. |
| Taxonomy | A way to group related entries. A category or tag is a term in a taxonomy. |
| Archive | A public listing, such as all the posts in one category. |
| Query card | The repeated layout used for each entry in a list. |
| Media item | A file in the library with metadata. The same file can have different captions in different blocks. |

## Publishing

The **working draft** is the site editors see. **Draft** is also an entry status that keeps one item out of a release. **Saved** confirms the working copy reached the server. **Ready for publication** means an entry is eligible for the next release.

A **revision** records an edit to an entry. A **release** records a published site. Restoring either updates your working copy so you can check the result before publication. A [backup](../operations/backup.md) also protects the database and uploaded originals.

## Extensions and accounts

- A **plugin** adds a block, an action or another behavior. A **package** is portable data for a plugin or theme. An **operator module** is trusted code installed on the server.
- An **application password** authorizes a client with your account’s permissions. Revoke it separately when you stop using that client.
- The **owner** is the protected administrator created during setup. The **operator** is the person with access to the host, process configuration and backups.
