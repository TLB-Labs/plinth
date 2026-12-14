# Plinth Calculator

Use **Service quote** to price a session, rental or other service sold in whole units. Choose **Materials by area** when customers need to buy complete packs to cover a measured space. Each block keeps its own settings, so the same page can offer both.

This [included plugin](../developers/extensions.md#included-plugins) ships with Plinth v0.2.0 and later. It starts off.

## Add a calculator

1. In **Plugins**, activate **Plinth Calculator**. Open a page in the builder and choose **Insert → Plinth Calculator**.
2. Select the block and open **Content**. Choose the calculator type and currency. Leave **Heading** blank to use the built-in heading for that type.
3. Expand a row to edit it. Use the arrows to move the most popular service or material to the top. It becomes the starting choice. The other type’s settings stay saved when you switch.
4. Set **Fixed fee** and **Tax rate (%)**. Use zero to omit either line. Add a note explaining what the estimate includes and how to request a confirmed price.
5. Choose a **Result background** and **Result text** with strong contrast. Adjust **Corner radius** to match the page. The result sits beside the controls in wide blocks and below them in narrow columns.
6. Open **Preview** to change visitor inputs. Check the totals on desktop and mobile. The selected service or material wraps to show its full name, price and units. Publish the site when ready.

The editing canvas and browsers without JavaScript show a worked example from the starting values. With JavaScript, the estimate updates as visitors type. **Reset estimate** restores the first choice, starting numbers and preselected extras. Each calculator runs in the visitor’s browser. It makes no network requests, stores no answers and sends no enquiry.

## Price a service

In **Services**, enter a name and a price per unit for each option. Change **Quantity label** to the unit you sell, such as Hours, Days or Guests. **Starting quantity** can be any whole number from 1 to 9,999.

Under **Optional extras**, add a row for each one-off charge. Tick **Selected by default** for any that should start checked. Remove all extra rows to hide this section. Visitors can change their selections with the keyboard using Tab and Space.

Try the default service with **Fixed fee** set to 10 and **Tax rate (%)** set to 20. Keep the starting quantity at two and tick **Written report** in Preview.

| Component | Amount |
| --- | ---: |
| Design consultation, 2 hours at £75 | £150.00 |
| Written report, once | £35.00 |
| Fixed fee, once | £10.00 |
| Subtotal | £195.00 |
| Tax at 20% | £39.00 |
| Estimated total | £234.00 |

## Estimate materials

Choose **Materials by area**. Set **Area unit** to square metres or square feet. Enter **Starting area** and **Starting waste allowance (%)**. Visitors can change both. Changing the area unit updates the label only. Enter the matching area and coverage measurements yourself.

For each material enter a name, **Area per pack** and **Price per pack**. Use the coverage for the entire pack. For a pack of ten tiles covering 0.15 m² each, enter 1.5.

The calculator adds the waste allowance to the measured area, divides by coverage per pack and rounds up to the next whole pack if needed. It calculates pack count before rounding the displayed area up to two decimals. The breakdown shows how much area the purchased packs cover.

With the starting oak boards, 20 m² plus 10% waste requires 22 m². Each pack covers 2.2 m², so the estimate is exactly 10 packs at £48, or **£480** before fees and tax. Change the area to 20.01 m² and the estimate rises to 11 packs, or **£528**.

## Check the numbers

- Use amounts without currency symbols or thousands separators. Prices, fees, areas and rates accept up to two decimal places. The selected currency controls formatting only.
- Prices and fees range from 0 to 999,999.99. Areas and pack coverage range from 0.01 to 999,999.99. Enter percentages from 0 to 100. For 7.5%, enter `7.5`.
- Each list accepts up to 24 rows. Keep at least one service or material. A service price is multiplied by the quantity. Extras and the fixed fee apply once. In both modes, the tax rate applies to the entire subtotal, rounded once to the nearest cent or penny.
- If the calculator reports that an estimate is unavailable, open **Content** and check for missing names, invalid numbers or zero coverage. Extremely large totals can exceed the supported calculation range. Check that you entered a price per pack and used matching units.
