# Build your first plugin

Add a **Visiting hours** block to the editor. The designer can change the label and hours on each page. This example uses a Plinth JSON package that an administrator can install from the dashboard.

## Create the package

Copy the following into a plain text file named `VisitingHours.plinth.json`. Use [API 1](plugin-api.md#upgrade-and-recover) and a distinct `id` as the permanent identity of this package. The `Plinth` prefix is reserved for included plugins. The `title` is what an editor will search for.

```json
{
  "kind": "plugin",
  "apiVersion": 1,
  "id": "VisitingHours",
  "title": "Visiting hours",
  "version": "1.0.0",
  "icon": "clock",
  "description": "An editable opening-hours card.",
  "block": {
    "fields": [
      {"key": "label", "type": "text", "label": "Label", "default": "Visit the studio"},
      {"key": "hours", "type": "text", "label": "Hours", "default": "Saturday, 10 am to 4 pm"}
    ],
    "view": {
      "tag": "aside",
      "variant": "card",
      "children": [
        {"tag": "strong", "text": "{{label}}"},
        {"tag": "p", "text": "{{hours}}"}
      ]
    }
  }
}
```

Each field supplies a value. The view describes the HTML structure. The renderer escapes values before placing them in the chosen tags.

## Install and insert

1. Open **Plugins → Install plugin** as an administrator. Select your JSON file.
2. Check the name and version. Enable activation for the draft and install the plugin.
3. Return to the visual editor. Open **Insert** and search for **Visiting hours**.
4. Insert the block into a section. Open **Content** and change the hours. Duplicate the block and give the second copy a different label.

Preview the page. The original block should keep its label when you edit the copy. Try a label containing `&` or `<` to check that the visitor sees literal text.

## Release and update

After reviewing the draft, publish the **site**. A new package needs a site release before it can be used on the published page. Open the visitor page and verify both versions of the card.

To try an update, keep the same package ID and field keys. Change the default label and set the version to `1.1.0`. Install the updated file, review the changes and compare a new card with the ones already on your page. Existing saved values take precedence over new defaults.

## Choose the right extension path

For spacing, alignment and color controls, add [responsive styles](extensions.md#controls-and-responsive-styles). To apply a design to the whole site, [create a theme](extensions.md#create-a-theme). For custom executable behavior, review the [operator extension model](extensions.md#operator-extensions) and the shared TypeScript contracts first.
