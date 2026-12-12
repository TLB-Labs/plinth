# Publish your first page

Create a page called **Visit the studio** at `/visit`. You’ll write on the canvas, check the layout on a phone and confirm the result as a visitor. Use a new local [starter site](quickstart.md) for this exercise.

## Create the page

1. In the visual builder, open **Pages → New page**.
2. Enter **Visit the studio** in **Title**. Set **URL slug** to `visit`. Choose **None** for the parent and leave the default layout selected.
3. Open **Publishing**. Select **Ready for publication** for the status. Keep visibility public and leave the date blank.
4. Choose **Save**. This adds a page to the draft.

![New page settings with the title Visit the studio and the slug visit](../images/page-settings.jpg)

## Write on the canvas

The default layout takes its header and footer from the home page. The large title comes from the page settings. Double-click **Add your text here.** and type the following sentence.

> Our studio opens on Saturdays from 10 am to 4 pm.

Press **Escape** and wait for **Saved** in the toolbar. If you need to change the title, use **Pages** and choose **Page settings** beside the new entry.

![The new paragraph and page title in the Plinth editor](../images/visit.jpg)

## Check a small screen

Switch to **Mobile** in the toolbar. Look for awkward line breaks, clipped text or a link that is hard to tap. If you change typography in this view, check the **Mobile styles** label first. Switch back to **Desktop** and compare.

![Visit the studio on a narrow mobile canvas](../images/visit-mobile.jpg)

## Review the first release

Choose **Publish**. Check the address and summary. On an unchanged starter site with this new page you should see six entries ready. The first release publishes the other ready sample entries too. Only proceed with content you are happy to show at the site address.

![The release panel for the new page and the ready entry count](../images/visit-release.jpg)

Choose **Publish site**. Once the release completes, open [the local page](http://127.0.0.1:4090/visit) or append `/visit` to your own address. You should see the new title and opening hours without the editing panels.

![The public Visit the studio page with the new opening hours](../images/visit-published.jpg)

## Add the page to navigation

The new page has a public address. Add it to the header so visitors can find it from the home page.

1. Select the Plinth logo to return to the dashboard. Open [Navigation](../design/navigation.md) and choose **Main navigation**.
2. Choose **Add entry**. Select **Visit the studio · /visit** and set **Link label** to `Visit`. Leave **Parent link** at **Top level** and choose **Save link**.
3. Under **Placement**, check that **Use for primary navigation** is selected. Choose **Save menus**.
4. Open the builder and select **Preview**. Look for **Visit** in the desktop header. Switch to **Mobile** and open **Menu** to see the same link.
5. Leave Preview. Choose **Publish → Publish site** to release the shared menu. On the public home page, follow **Visit** to check the address and opening hours.

![Main navigation with Visit as the fourth link and Use for primary navigation selected](../images/navigation.jpg)

## Try a second edit

Return to **Visit the studio** in the builder and change the hours to **11 am to 5 pm**. Wait for **Saved** and refresh the public page. Visitors still see **10 am to 4 pm**. Choose **Publish → Publish page** to release just this entry. Refresh the visitor tab and check the new hours. See [visibility and releases](../publishing/publishing.md#visibility-and-releases) for schedules, private pages and review.
