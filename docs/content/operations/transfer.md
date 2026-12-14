# Content transfer

Administrators can open **Tools** at `/admin/tools` to download or import the current draft. Keep exports private. They include unpublished, private and protected content.

1. Select **Download JSON** to keep a copy of the current draft. For a full site move or recovery, [back up the database and uploads](backup.md).
2. In **Import content**, choose a UTF-8 Plinth JSON export up to 34 MiB. The resulting draft must fit within 32 MiB.
3. Choose **Merge and skip matching entries** to keep the current settings, or **Replace entire draft** to import the settings and all content from the file.
4. Select **Preview import**. Review the counts, the sample of up to 20 entries and any warnings. Select the confirmation checkbox, then **Import into draft** or **Replace draft**. If the file, mode or draft changes, preview again.
5. Check links, media, dates, authors and visibility in the editor. Publish separately when ready. The live release stays unchanged until you publish.

## Plinth JSON

When you preview **Replace**, check how many entries will disappear and how many existing entries will change. The unpublished count is the subset of those two groups with work outside the published version, including other authors’ drafts. Check the shared settings, templates, package downgrades and size of the recovery copy even when no entries change. Recheck the preview after any change to the file or draft.

Before replacing a shared draft, ask everyone to save and pause, then [verify a full backup](backup.md). Close or reload other editor tabs after the import. From v0.5.0, **Replace** records a [draft recovery copy](../publishing/revisions.md#recover-a-saved-draft) before committing the change. Note the copy number in Tools. In the builder, administrators can compare and restore it under **History → Draft recovery copies**, even before the first publication. **Merge** creates no whole-draft copy. The operator log records replacement attempts by time, site, internal account ID and outcome. It omits file contents and account names.

The export carries the site's draft, including editable blocks, settings, terms and media references. It excludes uploaded binaries, accounts, passwords, release history, draft recovery copies and revisions. Use the same installed themes and plugins at the destination. Restore referenced uploads separately.

**Merge** keeps an existing entry with the same Plinth ID. Otherwise it checks the slug under the matching destination parent. For example, having `/about/team` still lets you merge `/careers/team` and its children. If `/careers/team` already exists, new pages beneath it join that branch. Top-level pages, posts and custom entries share one set of slugs.

Native merges add missing terms, content types, field names and compatible taxonomy definitions. Shared taxonomies keep the destination’s labels and existing terms. Matching hierarchies gain missing terms and content type associations. If one definition is flat and the other hierarchical, the preview lists the conflict and imported entries lose those assignments.

**Replace** keeps imported [cookie categories and services](../admin/consent.md) as editable content, removes the imported Tag Manager container ID and switches consent and [page counts](../admin/page-counts.md) off in the draft. Review the policy, settings and tags before publishing. The JSON file does not carry page totals or individual visitors’ choices.

Entries whose author is missing become drafts assigned to the importer. The public homepage must remain available, so it is reassigned without becoming a draft. If a password reference cannot be resolved, the entry becomes a private draft. Set a new password before making it available.
