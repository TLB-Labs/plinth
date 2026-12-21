# Global styles

Open **Appearance** from the dashboard. Choosing a theme changes the design preview. Use **Global styles** to set the body and heading fonts, paper, text and accent colors. Reset a color or select **Theme default** to use the theme's values again.

Choose **Save changes** to keep the design in your draft. If you try to leave with unsaved changes, cancel the browser prompt to keep editing. A failed CSS check leaves the rules in the editor so you can correct them and save again.

![Appearance showing the draft theme and global style controls](../images/appearance.jpg)

## Style Book

Open **Appearance → Style Book** to try your current draft and unsaved changes on a sample collection. The examples use local artwork and example posts, so you can compare themes without changing pages or opening private entries.

1. Start with **Overview**, or switch to **Text**, **Media**, **Design**, **Forms** or **Posts**. Choose desktop, tablet or mobile to see how the layout adapts. The preview fits the available space.
2. Click an editable sample, or use Tab and Enter to select it. The **Blocks** panel opens its shared defaults. Changing the **Style defaults for** menu also takes you to a corresponding example. Blocks without shared defaults appear for reference.
3. Switch to **Global**, **Colors** or **Theme** to adjust the whole design. Select a swatch in **Overview** to find its control. Select an inherited theme swatch in **Colors** to make an editable site override.
4. **Done** and Escape return to Appearance and keep edits in the form. **Save changes** saves the complete Appearance draft. Publish the site separately when ready.

The examples show shared styles. Check a specific page in the visual editor to see how local overrides affect it.

## Use a block as the site default

As an administrator, select a heading, paragraph, button, link, list or code block. Entry titles use heading defaults. Ordered and bulleted lists share defaults, as do code and preformatted blocks.

1. On **Desktop**, open **Style** and set a font, weight or solid color on the block.
2. Choose **Apply globally** at the bottom of Style or in **Layer actions**. The dialog shows the current and proposed values. **Theme** means there is no explicit value for that property.
3. Keep only the changes you want other blocks to inherit. For example, share a heading’s font and weight but uncheck its size so a large cover title stays unique.
4. Choose **Apply globally**. The selected block now inherits those defaults. **Undo** restores the old defaults and local settings together. Check the result at smaller widths before you **Publish site**.

![Review of heading defaults with the cover title size unchecked](../images/apply-globally.jpg)

The review uses the block’s desktop settings. It can transfer typography, solid colors, corner radius, equal padding on all sides and uniform solid borders. Global sizes and padding use fixed pixels. Unsupported values, named color links, gradients, uneven edges and device overrides stay local. Blocks with their own settings keep them. Newly inserted individual blocks follow the defaults. Copied blocks and designed layouts retain their explicit styling.

The change is saved to your draft and [style history](#style-history). Publishing only an entry uses the previous live defaults. Use a site release to publish the design and the selected block together.

## Style history

Administrators can open **Appearance → Style history** to compare saved global styles. The first change records the starting styles. Plinth keeps the latest 30 states, including the current one. Editing a page alone leaves this history unchanged.

1. Choose an earlier revision by date, editor or color swatches. The theme name in the list is historical. The preview uses your current draft theme, so you can see how an older style will look on it.
2. Switch between **Current draft** and **Restore preview**. Use the Style Book groups and device buttons to check text, buttons, forms and other examples. **Overview** shows the color palette and duotone presets.
3. Leave only the groups you want checked. You can restore colors, typography, the named palette, duotone presets, block and element defaults, and additional CSS separately. A group replaces its current values, including removing overrides that were absent then. Plinth checks historical CSS before applying it to the preview.
4. Choose **Restore to draft** to save the selected groups as a new revision. The theme, pages, templates and published site stay unchanged. To reverse a restore, choose the previous revision. Publish separately when ready.

Close the history to keep working on unsaved Appearance changes. Save them before restoring. If another editor has saved a newer draft, reload Appearance and compare again.

## Duotone presets

Open **Appearance → Color palette** or **Style Book → Colors**. Choose **Add duotone**, name the preset and set the shadow and highlight colors. Choose an inherited theme preset to override it for this site. Save your changes, then [apply the preset to an image or gallery](../editor/photos.md#duotone).

Changes to a preset affect every block linked to its ID on the next site publication. Removing a local override reveals the theme or built-in preset with that ID. If no matching preset remains, the block uses its original pair of colors. The site and theme can each have up to 12 custom presets. A saved theme variation can carry up to 12 presets in total.

## Additional CSS

1. Select a layer and open **Settings → Additional CSS classes**. Add one or more names such as `feature-card` or `coastal wide`. Separate names with spaces or line breaks. Simple names start with a letter or underscore and can include digits and hyphens. The limit is 64 characters per class and 255 total. The field also accepts [supported utility classes](../developers/tailwind.md#use-classes-in-the-builder). A matching stylesheet supplies the design. An incomplete class shows a message and leaves the last valid draft value in place.
2. As an administrator, open **Appearance → Additional CSS** or the Style Book's **CSS** panel. The editor checks each change on the server. A valid rule updates the sample. An error keeps the last valid preview in place.
3. Choose **Save changes**. Check the page in the builder and publish the site to release the rules. They stay with the site across theme changes. A downloaded theme variation omits them.

```css
.feature-card {
  border-radius: 18px;
  box-shadow: 0 12px 32px #19315620;
}

@container (max-width: 580px) {
  .feature-card .node.heading {
    color: var(--accent) !important;
  }
}
```

Rules use [CSS scope](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@scope) inside `.site`. Use `:scope` for the site root. The canvas and published page both support width container queries. Media queries follow the browser viewport. Individual inline styles can take precedence over a rule. Clear the local setting or use `!important` deliberately. The examples in the Style Book have their own classes. To see a rule that uses a class you added, open the actual page.

Use up to 16,384 characters. Supported rules include typography, color, borders, shadows, spacing, layout, transforms and transitions. You can use common interactive and structural selectors, single min-width or max-width queries, color scheme and reduced motion preferences. Theme variables include `--paper`, `--ink`, `--accent`, `--display`, `--body` and `--swatch-<id>`.

If the check flags `@import` or another unsupported rule, use the reported line and column to find it. Only `@media` and `@container` are supported at the top level. Put each query in its own block with complete selectors inside.

The parser rules (`server/extensions/additional-css.ts`) exclude imports, resource URLs, font files, attribute selectors, escapes, custom properties and nested selectors. Use the [font library](fonts.md) for local typefaces. An operator can install a full [theme stylesheet](../developers/extensions.md#operator-extensions) on disk.

## Named colors

1. Under **Color palette**, choose **Add color**, name it and pick the color.
2. Choose **Save changes**. Open the visual builder and select a layer.
3. In **Style**, the dots below each color control are the saved palette. Selecting a dot links that fill, text, border or gradient color to the named color. A direct choice in the color input removes the link on that device.
4. Changing the color in Appearance updates every linked use. Each use retains a fallback copy of the color from the time it was linked, so deleting a palette entry keeps a workable design. Resetting a layer's color on a smaller screen restores inheritance.

Each site and theme can supply up to 24 named colors. Choose a theme swatch in Appearance to create a local override with the same ID. Removing the override reveals the inherited theme color. **Save variation** captures the combined palette and element defaults. Limit the combined set to 24 colors when exporting a theme.

## Background gradients

Select a block in the visual builder. Under **Style → Background**, set **Gradient** to **Linear** or **Radial**. Choose the **From** and **To** colors directly or link each to a named swatch. Linear gradients also have an **Angle** from 0° to 360°. The preview strip shows the blend and transparency as you edit.

**Opacity** controls how much of the gradient appears above the solid **Fill** or image. It starts at 100% on ordinary blocks and 45% on image covers. A cover applies the tint to every slide, keeping the focal point and the separate dark **Overlay**. Use **Text effects** to set a heading or paragraph's own text gradient independently.

Tablet inherits desktop settings, and mobile inherits tablet settings. Choose **None** to turn off the gradient at the current size. **Reset gradient** clears only that device's gradient settings and restores inheritance, leaving the fill color, spacing and other styles intact.

## Typography and controls

Choose a category under **Blocks and elements**. The sample illustrates how the selected element looks with the draft theme and your current choices. Adjust typography, letter case, text decoration, color, background, border and padding. Numeric dimensions use pixels, except line height which uses a percentage. Blank controls inherit existing styles. Use **Reset element** to clear only that category.

Defaults apply across pages and templates. A layer’s own values can override these defaults. Clear its individual size or color to see the shared style. Third-party theme CSS with higher specificity can also override a default.

Select a heading or paragraph in the builder and open **Text effects**. Choose **Linear** or **Radial** fill, edit both colors and set the angle for a linear gradient. Choose **Light**, **Strong** or **Glow** for the text shadow. Use a solid base text color that stays readable in print and in forced-color mode. Tablet and mobile can have their own effects.

Save design changes to the draft, review in the builder and choose **Publish site** to update the live design.
