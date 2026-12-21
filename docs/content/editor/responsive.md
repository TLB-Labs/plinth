# Designing for different screen sizes

Select a layer, open **Style**, then choose **Desktop**, **Tablet** or **Mobile** in the toolbar. The strip above the inspector controls shows which view you’re editing.

| View | Canvas width | Published page width | Starting styles |
| --- | --- | --- | --- |
| Desktop | At least 1000 px | Above 900 px | Base styles |
| Tablet | 768 px | Above 580 px through 900 px | Desktop |
| Mobile | 390 px | Up to 580 px | Desktop and Tablet |

From v0.7.0 the editor opens in the view matching the browser width. A 390 px phone starts in **Mobile** and an 820 px tablet starts in **Tablet**. You can switch views at any time. Rotating the screen or resizing the window keeps the selected view until you reload. Choose **Desktop** before editing base styles if you started in a narrower view.

On a touch screen, double-tap a paragraph to write on the canvas. Choose **Done** in the top bar to finish editing and wait for **Saved**. You can also use **Content** to edit a selected layer. Finishing an edit leaves it in the draft.

**Fit** scales the canvas down to the available space while preserving its layout width. Choose a percentage to zoom in or out and scroll around the design. The published page uses the actual width available to the site.

## Test any width

In **Preview**, drag either side handle. The width can range from 280 to 2,560 pixels. Use the toolbar's pixel field on wider screens to type a precise value. Press Enter to apply it or Escape to cancel. When a handle has focus, use the arrow keys for one-pixel steps, hold Shift for ten, or use Home and End for the limits.

The highlighted device and its style controls follow the current width. A 580 px canvas uses Mobile and a 581 px canvas uses Tablet. Return to editing to make changes at that width. Choose a device icon to return to its preset. Adjusting the canvas itself never changes the saved page.

Select **Preview in a new tab** to see the saved draft at the actual browser width. See [draft previews](../publishing/publishing.md#preview-without-publishing) for how permissions, navigation and comments work.

## Change a single view

Set a heading size of 72 on Desktop, then 51 on Tablet. Mobile now uses 51 too. Give Mobile its own size of 38 and it keeps that size when Tablet changes. To inherit a numeric setting again, clear its input. **Reset** on Tablet or Mobile clears all overrides on that layer for the selected view, including visibility. Undo restores them.

The eye in **Style** affects only the active view. For example, hiding a layer on Tablet leaves it visible on Mobile. Select the hidden layer in **Layers** and use the eye again to bring it back. Device visibility uses CSS and leaves the layer in the published HTML. **Settings → Hidden** removes the layer everywhere.

Text, media, links and the order of blocks stay shared across all views. **Copy styles** includes the Tablet and Mobile overrides and preserves the destination’s visibility.

## Fill the screen

Under **Style → Size**, turn on **Full height** for a section. It fills at least the visible height of the canvas or reader’s viewport. The section grows if its contents need more room. Turn it off at a smaller breakpoint to restore the usual minimum height. The switch also works on a [photo or video cover](photos.md#section-covers).

## Keep a section visible while scrolling

Select a top-level section, such as the site header. Open **Style → Position** and turn on **Stick to top**. **Top offset** sets the gap between the section and the top of the screen, from 0 to 500 px. Use a solid background if the content underneath makes the text hard to read.

Scroll in **Preview** to try it. The section stays in its normal place while you edit. In Preview and on the published page, it sticks once it reaches the offset and stops at the end of its container.

To keep a header visible on larger screens only, turn on **Stick to top** on Desktop and turn it off on Mobile. Tablet and Mobile inherit the switch and offset separately. Clear the offset to inherit it, or use **Reset** to clear all overrides for that view.

Position is available for top-level sections in any layout, including rows and grids. Nesting a section or using it in a query card pauses its sticky behavior. Moving it back to the top level restores its settings.

## Size and align a layer

- Drag the side handle to change width as a percentage of the parent’s content area. The handle snaps near common column widths. A section also has a bottom handle for minimum height when **Full height** is off. Content can make it taller.
- Hold **Shift** for larger steps or **Alt/Option** for precise adjustments. Press **Escape** to cancel a drag. Releasing the pointer saves one change to Undo.
- Tab to a handle and use the arrow keys for single steps or **Shift + Arrow** for ten steps. **Home** and **End** jump to the allowed limits.
- **Max width** caps the layer itself. **Content width** centers a section’s contents within a narrower area while keeping the section background full width. Enter 0 to remove an inherited cap. **Align self** positions the layer within its parent.
- Desktop spacing and minimum height scale from a 1000 px design width. Desktop type also scales within limits. Tablet and Mobile overrides for those values use fixed pixels. **Line height** uses a percentage of the font size and **Tracking** adjusts letter spacing in pixels.

Open **Spacing** to adjust padding inside the layer and margins around it. Negative margins can overlap adjacent layers. The chain button links all four sides of one control. Under **Border & shadow**, choose a line style, color and corner radius, adjust the width of each edge, then choose a shadow preset.
