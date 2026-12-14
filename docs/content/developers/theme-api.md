# Theme CSS reference

Use these hooks in native CSS or in [Tailwind source](tailwind.md). They apply to the visual canvas and published pages. Start with a [project theme](site-project.md#add-a-block-and-a-theme) and keep selectors under `.site` so the dashboard keeps its own styling.

## Set the site defaults

```css
.site {
  --paper: #fffaf0;
  --ink: #152f32;
  --accent: #006a61;
  --body: Arial, sans-serif;
  --display: Georgia, serif;
}
.site .field-note {
  color: var(--ink);
  background: var(--paper);
  border-inline-start: 4px solid var(--accent, currentColor);
  padding-inline: 1.25rem;
}
.site .field-note .heading {
  font-family: var(--display, Georgia), serif;
}
```

Add `field-note` to a section’s **Settings → Additional CSS classes** and place a heading inside it. Check both the canvas and a published page. Change the accent in the site design. The rule picks up the new colour without recompiling a theme that already contains it.

| Variable | Purpose |
| --- | --- |
| `--paper` | Site background |
| `--ink` | Default text colour |
| `--accent` | Accent for controls, links and custom details |
| `--body` | Body font family |
| `--display` | Heading font family |

A theme can leave variables unset. Supply a fallback when you depend on a particular value. The chosen theme loads first. Plinth then emits any site-level colour and font selections on `.site`, design rules and scoped Additional CSS. More specific selectors and local block choices can take precedence.

## Target blocks

These are the supported CSS hooks for this edition. Target the class that expresses your intent. A header section can render as a landmark and a button link can render as an anchor.

| Selector inside the site | Use |
| --- | --- |
| `.site` | The site root on the canvas or public page |
| `.node` | A rendered block wrapper |
| `.section` | A layout section, including header and footer sections |
| `.heading` | A heading, including a post title |
| `.paragraph` | A paragraph block |
| `.button` | A button block |
| `.plugin-StudioChart` | A plugin block wrapper. Replace `StudioChart` with the exact, case-sensitive plugin ID. |
| `.field-note` | An example of a class you choose and apply to a block |

Keep your own classes specific to the design. Generated IDs, internal layout variables, editor controls, wrapper depth and the markup inside another plugin can change. The [chart example](plugin-api.md#install-the-chart) owns its plotting markup and scopes its styles to the chart. A theme can style the wrapper without depending on the SVG structure.

## Check both builds

1. Create a native project and a Tailwind project with the same content. Put the same class on the same block in both.
2. In the native project edit the selected theme. In the Tailwind project edit the source and run `npm run build:css`. Keep the starter’s `tw:` prefix for utilities.
3. Open the editor, preview and live site. Check the class and computed variables on the section, the inherited font on the heading and the border at a narrow width.
4. If the effect differs, check the active theme and local overrides first. Follow the [Tailwind build guide](tailwind.md) for utility discovery and compilation.
