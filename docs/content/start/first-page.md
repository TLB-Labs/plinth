# Publish your first page

Open the [visual builder](quickstart.md) on a new local site. If you chose the blank starter, build **Home** below. For the Forma Studio sample site, skip to [Create the page](#create-the-page) to add **Visit the studio** at `/visit`.

## Build a blank home page

1. On the empty canvas, choose **Start with a heading**. Plinth adds a section with a level-one heading and selects the word **Home**. Type `Studio North` to replace it. This changes the visible heading. **Page settings** controls the page title.
2. Press **Enter** to start a paragraph. Type `Our studio opens on Saturdays from 10 am to 4 pm.` Press **Escape** to finish writing.
3. In **Layers**, select **Section**. Try changing **Style → Layout → Gap** to adjust the space between the heading and paragraph. Switch to **Mobile** and check the line breaks.
4. Choose **Preview**. Check the heading and hours, then press **Escape** to return. **Saved** means the draft is stored. You can leave it there and come back later.
5. To share the page, choose **Publish**. Check that the address is `/` and only one entry is ready. Choose **Publish site**, then **View live site** to check the result.

You can stop here. To add a second page, follow the steps below. A blank starter has no sample header, footer or menu. An entirely empty public page exposes its title to screen readers as a level-one heading. Adding your first block removes that fallback, so include a main heading in your design. You can add a [Navigation block](../design/navigation.md) to Home when you have another page to link to.

## Create the page

1. In the visual builder, open **Pages → New page**.
2. Enter **Visit the studio** in **Title**. Set **URL slug** to `visit`. Choose **None** for the parent and leave the default layout selected.
3. Open **Publishing**. Select **Ready for publication** for the status. Keep visibility public and leave the date blank.
4. Choose **Save**. This adds a page to the draft.

![New page settings with the title Visit the studio and the slug visit](../images/page-settings.jpg)

## Write on the canvas

The default layout copies the header and footer from Home if they exist. The large title comes from the page settings. Double-click **Add your text here.**, press **⌘/Ctrl + A** to select the placeholder and type the following sentence.

> Our studio opens on Saturdays from 10 am to 4 pm.

Press **Escape** and wait for **Saved** in the toolbar. If you need to change the title, use **Pages** and choose **Page settings** beside the new entry.

![The new paragraph and page title in the Plinth editor](../images/visit.jpg)

## Check a small screen

Switch to **Mobile** in the toolbar. Look for awkward line breaks, clipped text or a link that is hard to tap. If you change typography in this view, check the **Mobile styles** label first. Switch back to **Desktop** and compare.

![Visit the studio on a narrow mobile canvas](../images/visit-mobile.jpg)

## Review the first release

Choose **Publish**. In **Becoming public now**, look for **Visit the studio** at `/visit`. Check the [rest of the release](../publishing/publishing.md#review-a-site-release). On the Forma Studio sample site with this new page you should see six entries ready. A blank starter with Home and this page has two. If you published Home already, only the new page should be joining the public site. Scroll through the list before you confirm.

![The release panel for the new page and the ready entry count](../images/visit-release.jpg)

Choose **Publish site**. Once the release completes, open [the local page](http://127.0.0.1:4090/visit) or append `/visit` to your own address. You should see the new title and opening hours without the editing panels.

![The public Visit the studio page with the new opening hours](../images/visit-published.jpg)

## Add the page to navigation

If you started blank, follow [Show a menu on a blank site](../design/navigation.md#show-a-menu-on-a-blank-site) to link Home and Visit the studio, then skip to [Try a second edit](#try-a-second-edit). On Forma Studio, the header already contains a Navigation block.

1. Select the Plinth logo to return to the dashboard. Open [Navigation](../design/navigation.md) and choose **Main navigation**.
2. Choose **Add entry**. Select **Visit the studio · /visit** and set **Link label** to `Visit`. Leave **Parent link** at **Top level** and choose **Save link**.
3. Under **Placement**, check that **Use for primary navigation** is selected. Choose **Save menus**.
4. Open the builder and select **Preview**. Look for **Visit** in the desktop header. Switch to **Mobile** and open **Menu** to see the same link.
5. Leave Preview. Choose **Publish → Publish site** to release the shared menu. On the public home page, follow **Visit** to check the address and opening hours.

![Main navigation with Visit as the fourth link and Use for primary navigation selected](../images/navigation.jpg)

## Try a second edit

Return to **Visit the studio** in the builder and change the hours to **11 am to 5 pm**. Wait for **Saved** and refresh the public page. Visitors still see **10 am to 4 pm**. Choose **Publish → Publish page** to release just this entry. Refresh the visitor tab and check the new hours. See [visibility and releases](../publishing/publishing.md#visibility-and-releases) for schedules, private pages and review.

Ready to design a whole site? [Choose a workshop](../tutorials/practice-site.md) and follow a narrated build from a blank project to publication.
