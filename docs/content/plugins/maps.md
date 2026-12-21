# Plinth Maps

Turn a venue plan, floor plan or illustrated trail into a numbered guide. Visitors can select a pin or read the same stops in a list. The map runs on your site with a local image or the built-in garden plan. It uses no external map tiles or location permissions.

This [included plugin](../developers/extensions.md#included-plugins) ships with Plinth v0.2.0 and later. It starts off.

## Build a route

1. In **Plugins**, activate **Plinth Maps**. Open a page in the builder and choose **Insert → Plinth Maps**.
2. Select the map and open **Content**. Change **Map heading** to match the place. The starting **Garden trail** has five stops, beginning at the west gate and finishing at the café.
3. Leave **Plan image** empty for the garden illustration or choose **Choose image** to select or upload a local image. **Remove Plan image** returns to the garden. Add a **Plan description** that explains the orientation and key landmarks. For example, “The main entrance is at the bottom left. The lifts are opposite reception.”
4. Expand the first row in **Stops in route order**. Change **Place name** and click its position on the small plan. With the keyboard, Tab to the plan and use the arrow keys to move the pin by one percentage point. Use **From left (%)** and **From top (%)** for finer adjustments. Enter directions a visitor can follow without seeing the image.
5. Choose **Add stop** for another place. Use the arrows in each row to reorder your stops. Remove any unused examples. The first row is pin 1. Changing the order also redraws the route.
6. Set **Show route on arrival**. For independent destinations, clear it to start with pins alone. Choose contrasting **Pin colour** and **Pin text**, then choose a **Route colour** that stands out against your image.
7. Open **Preview**. Check the route in both directions on desktop and mobile. Publish the site when ready.

## Place stops accurately

The map keeps the image’s original proportions. Pin positions use the image edges as reference points, so a narrower column keeps the same alignment. For a room one quarter of the way across and three quarters of the way down, enter 25 for **From left (%)** and 75 for **From top (%)**. The centre is 50 and 50. Decimal values are accepted. Check the phone preview for overlapping pins. Visitors can also select closely spaced places from the list.

From v0.7.0, when the plan is narrower than 760 px, visitors can scroll down the page through the entire list of stops. This also works in a narrow column on a larger screen. Wider layouts put a scrollable list beside the map. In the builder, the list stays compact so you can place pins. Use **Preview** to check the visitor layout.

Each map holds 1 to 40 named stops. The route draws straight segments between consecutive pins. Add a stop at a bend to keep the line on a path. Include directions such as “Take the left fork after the bridge” in **Directions or details**. Review the positions and directions if you change the plan image.

## Link to a page

In **Public page URL**, type part of a page or post title. Choose a result with the mouse or use the arrow keys and Enter. You can also enter a public entry’s path on this site, such as `/visit/access`. To send readers to a section, add its anchor, such as `/visit/access#lifts`. Add **Link text** that describes the destination. Leave the URL empty for a stop without a link.

The link appears beneath its stop in the list. Plinth omits links to missing, private, password-protected, scheduled or draft entries and external addresses. Check the path again if you change an entry’s slug. The stop name and directions are public text regardless of the linked page’s visibility.

## Explore the map

- Select a pin or a place in the list to highlight both. With the keyboard, use Tab to reach a place and Enter or Space to select it.
- Use **+** or **−** to move between 100% and 400%. On a zoomed plan, drag with a mouse or swipe on a touch screen. Focus the map and use the arrow keys to pan. Selecting a stop brings its pin into view.
- Choose **Route** to toggle the connecting line. This control appears for maps with at least two stops. **Reset view** or Home returns to the starting scale and clears the selection.
- Without JavaScript, visitors still see the plan, numbered pins, starting route visibility, directions and public links.
