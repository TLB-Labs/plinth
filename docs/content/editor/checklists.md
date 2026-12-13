# Checklists

Turn a **List** or **Ordered list** into steps visitors can check off. Each visitor controls their own progress. The site receives no answers or completion reports.

If you installed v0.1.1, [run Plinth from source](../start/quickstart.md#work-on-plinth-itself) to use this feature.

## Make a checklist

1. Insert **List** or **Ordered list**, or select an existing list on the canvas.
2. Open **Content** and turn on **Track checklist progress**. Use **Numbered** to keep step numbers and set **Start at** if the list continues an earlier sequence.
3. Double-click the text of a step to edit it. Press **Enter** for another item, **Tab** for a nested step and **Shift + Tab** to move it back out. **Shift + Enter** adds a line to the same step. The usual [list formatting and links](blocks.md#lists) still work.
4. Open **Preview** and tick a few items. Check the count and progress bar on a phone-sized canvas. Use **Reset checklist** to clear the ticks. Preview changes never read or save a visitor’s progress.
5. Publish the page. To return to an ordinary list, turn off **Track checklist progress** and publish again.

Each non-empty item counts as one step, including each nested item. Checking a parent leaves its children unchanged. Visitors can use **Tab** to reach a checkbox and **Space** to change it. Opening a link in a step leaves its checkbox unchanged.

## Remember progress

Progress lasts for the current view unless the visitor selects **Remember on this device**. This option applies only to that checklist on that page in the current browser. The browser stores the checked states and a fingerprint of the list, without saving the item text or links. Publishing changed list content starts a fresh checklist.

**Reset checklist** clears the ticks and keeps the visitor’s memory preference. Turning off **Remember on this device** removes the saved progress and leaves the current ticks in view. On a shared device, turn it off before leaving.

If browser storage is blocked, visitors can still use the checklist during that visit. With JavaScript disabled, the checkboxes and links work, while the progress counter, reset and memory controls stay hidden.
