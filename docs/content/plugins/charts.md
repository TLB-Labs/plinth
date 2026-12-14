# Plinth Charts

Turn a short list of values or the numeric fields of public entries into a bar, line, donut or pie chart. Visitors can explore each point and open a table of the plotted values. Plinth draws the chart locally without an external chart service.

This [included plugin](../developers/extensions.md#included-plugins) ships with Plinth v0.2.0 and later. It starts off.

## Build a chart

1. As an administrator, activate **Plinth Charts** under **Plugins**. Open a page in the builder and choose **Insert → Plinth Charts**.
2. Select the block and open **Content**. Change **Chart title** and **Series name**. Add a **Unit** such as kg, visits or %. Use 25 for 25%.
3. Leave **Data source** set to **Manual values**. Expand a point to edit its category and value. Use **Add point** and the arrows to add or reorder categories. You can plot up to 24 points.
4. For a comparison, choose **Bar** or **Line**, enter a **Second series name** and fill in **Second value** for every point. Clear the second series name to display one series again.
5. Pick colors that stand out against the section background and each other. Check **Preview** at desktop and mobile widths, then publish the **site** to release the activation and chart.

Use a **Bar** chart to compare categories or a **Line** chart to show changes in order. Both accept zero, negative values and decimals such as `-3.5`. A line chart uses a dashed stroke for the second series.

Use **Donut** or **Pie** for shares of a whole. These use the first series only. Every value must be non-negative and at least one must be positive. The key shows each category's percentage of the total. The first two categories use the selected colors. Plinth assigns the remaining colors. The table remains available if the values cannot be plotted as shares.

## Plot public entries

Building a project plugin? [Download the complete TypeScript example](../developers/plugin-api.md#install-the-chart) to use the same chart through API 1.

For example, to compare visits across venues, create one post per venue. Under **Details → Custom fields**, add `visits` to each post and enter a number such as `1200`. Keep units, commas and other text out of the field. Use only [fields intended for visitors](../design/bindings.md).

1. Switch **Data source** to **Public entries**. The manual points stay saved if you switch back.
2. Set **Content type slug** to `post`, `page` or the slug of a custom content type. Enter `visits` under **Numeric field key**. Entry titles supply the category labels.
3. Optionally enter a **Category slug** to include only that category and its descendants. Choose an entry order and a maximum of 1–24 entries.
4. To compare with a prior period, add a second numeric field to the same entries. Provide its key under **Second field key** and give the second series a name.
5. Review the source entries and the chart together. Publish the site to make both sets of changes available to visitors.

Plinth skips entries with missing or invalid numbers for a displayed series before applying the limit. Field keys must start with a letter and can contain letters, digits, underscores or hyphens. Private keys beginning with an underscore are excluded. Drafts, entries in review, future releases, trashed items, private pages and password-protected pages do not contribute points.

Preview uses the eligible entries in your working copy. The live chart reads the published release. Editing a field in the draft cannot change the live values by itself.

## Explore the data

Hover over or tap a category to read its full label and value. On a circular chart, use the slices or the key. Press **Tab** to enter the plot, then use the arrow keys to move between points. **Home** and **End** jump to the first and last points. Press **Tab** again to reach **View data table**.

In forced colours, the first series has a solid outline in the key. The second has a dashed outline, matching its dashed bar borders or line.

When a bar or line chart is wider than the available space, a hint below the plot tells you how many categories to expect. Scroll sideways to reveal the rest. Open **View data table** for full labels and values, including when JavaScript is unavailable.
