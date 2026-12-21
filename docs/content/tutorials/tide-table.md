# Build Tide Table, an illustrated field journal

Publish three dispatches from a fictional island. Give the newest story the front page, then let Plinth move it into the back issues when you publish the next one.

Follow [Set up a practice site](practice-site.md) first. For the full build, start with **Blank** and native CSS. Copy the kit’s `uploads` folder into the new site’s `data` directory before starting Plinth. You should have five files in `data/uploads/`. Leave `site.json` aside. If you imported the finished journal, go straight to [Check the first edition](#check-the-first-edition).

## Start the journal

[Install the journal and add the prints](../videos/tide-table-start.mp4)

In a fresh working folder, download the project above. Extract `tide-table.zip` into `files` and create a blank native CSS site alongside it. The macOS recording uses the latest installer at filming. A numbered handbook pins the command below to its own release. You can [verify the installer](../start/quickstart.md#check-a-release-download) before running it. Skip the first line if you already unzipped the kit.

```sh
unzip -q tide-table.zip -d files
node --version
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz tide-table --starter blank --css native --name "Tide Table" --yes
cd tide-table
mkdir -p data/uploads
cp ../files/uploads/*.webp data/uploads/
ls data/uploads
PORT=4097 npm run dev
```

Open [the local builder](http://127.0.0.1:4097/admin). Click the Plinth logo at the top left to reach the dashboard. If you’re using the [finished project](practice-site.md#open-the-finished-version), import `site.json` here, then skip to [Check the first edition](#check-the-first-edition).

## Set the type and paper

[Choose type, paper and ink](../videos/tide-table-paper.mp4)

1. In the dashboard, open **Settings → General**. Set **Site name** to `Tide Table` and **Tagline** to `An island field journal`. Keep `en-GB` and `UTC`. For **Date format**, choose the example with the month written out and no weekday. Choose **Save changes**.
2. In **Appearance**, keep **Forma**. Under **Global styles**, set **Heading font** and **Body font** to **Georgia**. Set **Background** to `#faf6eb`, **Text** to `#102e3e` and **Accent** to `#b73c1a`.
3. Copy **Additional CSS** from **Copy the layouts** into the **Additional CSS** box. Wait for the check to finish and choose **Save changes**. These rules give the masthead its double line and each story its coloured initial.
4. Open **Media**. Check for a wave mark, a cove, two birds, seaweed and shells. The layouts use the supplied filenames.

The supplied masthead describes the wave mark as “An orange sun above three blue waves.” The journal name sits beside it, so the description can focus on the artwork. Each story illustration has its own description.

Leave **Home** empty for now. Plinth copies its header and footer into new entries. You’ll share those parts once the stories are in place.

### Fix a font import

[Find an unsupported rule and install a local font](../videos/tide-table-fonts.mp4)

1. In your practice copy, put `@import "fonts.css";` on a new first line in **Additional CSS**. Check the message below the box. It should name the rule and point to line 1. Delete just that line and wait for the check to pass.
2. Open **Font library → Install font**. Use a web font you have permission to serve. The film uses `assets/inter.woff2` from the [extracted handbook](../start/quickstart.md#choose-the-matching-handbook). Its licence is in `assets/inter-license.txt`.
3. For that file, enter `Inter Latin` as the family name. Choose **Normal** and set the weight range to `100` through `900`. Check the licence confirmation and install the font.
4. Try `Tide Table · A whistle on the rocks` in **Sample text**. In **Global styles**, try **Inter Latin** as the heading font. Return it to **Georgia** and save. The journal’s own CSS also specifies Georgia. See the [font library guide](../design/fonts.md) to use a different face across a site.

## Write the first field note

[Add the shell print, excerpt and byline](../videos/tide-table-first.mp4)

Start with **Posts → New post**. On **General**, enter `A fan in the sand`. Let Plinth generate the URL slug and keep **Default layout**. Enter the excerpt below. Choose **Set featured image**, select the shell print and fill in **Image description**.

| Post | Excerpt |
| --- | --- |
| A fan in the sand | My father could draw a scallop in five strokes. I took a whole afternoon over one edge. |
| The floating forest | For three mornings I drew the same clump of bladderwrack. On the fourth, the tide came in. |
| A whistle on the rocks | Two oystercatchers, one narrow ledge and a small mystery about who gets the dry spot. |

| Image | Image description |
| --- | --- |
| `tide-table-shells.webp` | An orange scallop shell, two blue mussel shells and a fine strand of red weed on pale sand. |
| `tide-table-wrack.webp` | Forked golden fronds of bladderwrack floating over dark stones in clear green water. |
| `tide-table-oystercatchers.webp` | Two oystercatchers on a ledge above breaking waves. One has its bill tucked into its feathers. |

Under **Publishing**, set **Status** to **Ready for publication**, **Visibility** to **Public** and **Discussion** to **Close comments**. Enter the **Publish date** at 09:00 UTC. Leave the post unpinned. Use the same account as **Author** throughout.

Under **Details → Custom fields**, choose **Add a field** twice. Enter `note` and `byline` on the left and the matching values on the right. Include “By” in the value. The writers are fictional, so the public byline is separate from the account that owns the post.

| Post | Publish date | `note` | `byline` |
| --- | --- | --- | --- |
| A fan in the sand | 4 June 2026 | `No. 01   /   Shells` | `By Mara Bell` |
| The floating forest | 11 June 2026 | `No. 02   /   Seaweeds` | `By Kit Orr` |
| A whistle on the rocks | 18 June 2026 | `No. 03   /   Shorebirds` | `By Mara Bell` |

![Post settings for the third note with the public note and byline fields filled in](../images/tide-table-entry-details.jpg)

Choose **Save** to open the builder. To add the story, use the following steps each time this guide asks you to apply a layout.

1. Under **Copy the layouts**, find **A fan in the sand** and choose **Copy layout**.
2. In the builder, open the site menu beside the Plinth logo and choose [Code editor](../editor/code-editor.md). Select everything in **Block JSON** and paste the copied array. This replaces the starter blocks on this new entry.
3. Choose **Check blocks**, then **Apply changes**. Wait for **Saved**. The canvas shows the essay and its subheading. You’ll add the title, image and byline once for all three stories.

## Add the seaweed and bird stories

[Complete the set of three field notes](../videos/tide-table-stories.mp4)

Use the Plinth logo to return to the dashboard. Repeat **Posts → New post** for **The floating forest**, then **A whistle on the rocks**. Use the matching rows in the tables above for each post’s excerpt, print, description, date and fields. After saving, apply the layout with that post’s title. In **Posts** the bird story should be the most recent of the three.

## Introduce the writers

[Build About and edit the story on the canvas](../videos/tide-table-about.mp4)

Choose **Pages → New page**. Set **Title** to `About` and **URL slug** to `about`. Keep **Parent page** at **None**. Under **Publishing**, choose **Ready for publication**, **Public** and **Close comments**. Under **SEO → SEO description**, enter “Meet Mara Bell and Kit Orr, the two notebook keepers behind Tide Table.” Save and apply the **About** layout.

The cove print should appear beside “One bay, two notebooks” on desktop. Double-click the opening paragraph to try an edit, press Escape and use **Undo** to restore the original. For the touch version, follow the short exercise below.

### Try a change on a phone

[Try a change on a phone](../videos/tide-table-touch.mp4)

The film uses a 390 × 844 px touch simulation on Plinth v0.7.0. The [responsive canvas](../editor/responsive.md) starts in **Mobile** at widths up to 580 px.

1. Open **Pages → About**. Double-tap the first paragraph below “One bay, two notebooks”.
2. Select the whole paragraph. Try “Every Thursday, we sketch the same stretch of shore.” Tap **Done** and check where the next section starts.
3. Tap **Undo** in the top bar. If the formatting controls return, choose **Done** again. Wait for **Saved** and check the original introduction is back.

### Keep a writer’s credit

[Keep a writer’s credit](../videos/tide-table-authors.mp4)

Use a separate practice copy after publishing the first edition. Sign in as an administrator. The film starts with an editor and one [Author account](../admin/accounts.md#manage-access) for Mara.

1. Open **People → Add person**. Use `Kit Orr`, `kit@example.test`, **Author** and a unique practice password. Choose **Add person**. For real teammates, use **Invite** to let each writer choose a password privately.
2. In **Posts**, choose **Quick edit** beside **The floating forest**. Set **Publishing → Author** to **Kit Orr**. Under **Details**, check the separate `byline` field. This journal’s template prints “By Kit Orr” from that field.
3. Save the post. In **Dashboard**, choose **Publish site**, review the change and confirm.
4. To practise a departure, open **People → Manage** beside the test account. Check **Deactivate account** and save. This signs Kit out and revokes his application passwords. His existing credit remains.
5. In **Posts → All authors**, choose **Kit Orr (deactivated)**. Open **Quick edit → Publishing** to check the credit. Choose **Cancel** to keep it. New assignments require an active writer.

## Give every post the same opening

[Make a single template for the three essays](../videos/tide-table-template.mp4)

1. Open **Site templates → New template** on the dashboard. Set **Use for** to **Posts**, enter `Field note` in **Template name** and choose **Open editor**.
2. In **Layers**, select **Entry content**. Open **Layer actions** beside its name in the inspector and choose **Unlock block**. The new design moves this block down one place, so it needs to be unlocked for this edit.

![The Posts template showing the shell essay and the Unlock block command for Entry content](../images/tide-table-unlock.jpg)

3. Apply the **Field note** layout. Check that **Layers** shows **Story opening**, **Entry content** and **More from the shore**, in that order. Select **Entry content** again and choose **Layer actions → Lock block**.
4. In **Preview with**, switch from **A fan in the sand** to **The floating forest**. Look for Kit Orr’s byline, the seaweed print and the opening sentence about a pool shaped like a boot.

The [Posts template](../design/templates.md#individual-pages-and-posts) supplies the opening and a list of other stories. Its single **Entry content** block displays the selected post’s own paragraphs. You’ll style the list shortly.

## Assemble Home and share the masthead

[Arrange the front page and share the header and footer](../videos/tide-table-masthead.mp4)

In the dashboard, open **Pages → Quick edit** for **Home**. Under **SEO → SEO description**, enter “An illustrated field journal from the shores of Inish Bay. Read the latest observations from Mara Bell and Kit Orr.” Save, open **Home** and apply the **Home** layout. Look for the H1 “Latest field note” and two lists of linked titles. The first has one result. The second skips that result, so the lead can’t appear twice.

1. Select **Header** in **Layers**. Choose **Share header site-wide**, review the other layouts and confirm **Share header**.
2. Select **Footer** and repeat with **Share footer site-wide** and **Share footer**. Both parts now appear on About and around each story.
3. Expand **Header → Journal navigation**. Check the three links. **Latest** leads to `/`, **Earlier notes** jumps to `/#earlier` and **About** opens `/about`.

You can now change the [shared header](../design/patterns.md#share-headers-and-footers) in one place. Keep the linked blocks in position if you return to the code editor.

In Plinth 0.1.1 and later the confirmation counts five other layouts here, including the post template. The original recording uses 0.1.0, which counts only the four other entries in its message. On that version, share both parts before creating the query card so the card stays free of the site header and footer.

## Design one card for all the lists

[Build an illustrated query card](../videos/tide-table-card.mp4)

In **Site templates → New template**, choose **Query card** for **Use for**. Name it `Field note card`, choose **Open editor** and apply the **Field note card** layout.

Select **Post title** and check **Content → Entry → Link to entry**. Check the same setting on **Featured image**. On **Entry link**, **Destination** should be **This entry**. Those links follow the current result, even when a new story takes the lead.

Choose two different posts in **Preview with**. The title, picture, excerpt and date change together. The label and byline come from the [custom fields](../design/bindings.md) you filled in earlier.

## Connect the three lists

[Connect the lead, archive and related stories](../videos/tide-table-connect.mp4)

Open **Home** and expand **Latest note**. Select **Lead story** and open **Content**. Under **Result design → Layout**, choose **Field note card**. Repeat for **Earlier notes → Earlier field notes**, then open the **Field note** template and do the same for **More from the shore → Related notes**.

Each new card design has its own ID. Choosing the layout here connects your lists to the card you just made. Keep **Content type** at **Posts** and **Order** at **Newest first** for all three. Check the following values in **Query**, **Result design** and **Pagination**.

| Post list | Limit | Columns | Skip | Skip current entry |
| --- | --- | --- | --- | --- |
| Lead story | 1 | 1 | 0 | Off |
| Earlier field notes | 12 | 2 | 1 | Off |
| Related notes | 2 | 2 | 0 | On |

![The Lead story post list showing the newest post, a limit of one and Field note card selected under Result design](../images/tide-table-lead.jpg)

On **Earlier field notes**, **Navigation** is **Load more** with **Per page** set to `4`. The button appears once there are more than four earlier stories. Leave the other lists on **No pagination**.

For one final check, open **Field note**, preview **The floating forest** and select **Story opening → Introduction → Note label**. Under **Content → Dynamic content**, **Text source** should be `note`. If you see the fallback “Field note”, check the spelling of the post’s field name.

![The Field note template previewing The floating forest with its note field selected and Entry content locked](../images/tide-table-note-label.jpg)

## Check the first edition

[Preview and publish the first edition](../videos/tide-table-live.mp4)

1. Open **Home → Preview**. At desktop width the birds should face the headline. Switch to **Tablet** and **Mobile**. The picture moves above the headline and the two earlier notes stack on a phone.
2. Choose **Exit preview → Publish**. Expect **5 entries ready**. Read the [publication review](../publishing/publishing.md#review-a-site-release). Look for the two pages, three field notes and the shared template. If an entry is missing, check its **Publishing** tab for a draft or review status. Choose **Publish site** to include the design and all ready entries.
3. On the live site, follow **Read field note**. Under **More from the shore**, the bird story should be absent. Open **The floating forest** and check that the birds return as a suggestion. Follow **Back to top**, open **About** and use **Read the journal** to return home.
4. On a phone or in Mobile preview, open **Menu → Earlier notes**. Follow the shell story, then **Back to top**.

On the published home page, press **Tab** and then **Enter** on **Skip to content**. The next **Tab** should reach the lead story. To check how the same card serves a large print and two smaller ones, see the [workshop image measurements](../operations/performance.md#workshop-images).

![Mobile preview of Tide Table with the bird print above the title, byline, date and reading link](../images/tide-table-preview.jpg)

## Edit the next edition

[Change one excerpt in two places](../videos/tide-table-edit.mp4)

The preview and the download show the first edition. These last exercises take your own practice site one edition further.

In **Posts**, choose **Quick edit** beside **The floating forest**. Replace the excerpt with “A pool shaped like a boot and a forest that stands up when the tide comes in.” Save. Open the post and choose **Preview**. Follow **Latest** and scroll to **Earlier notes**. Both the post and its card should use the same excerpt. Follow the title back to the story, exit preview and choose **Publish → Publish post** to update both views on the live site.

## Prepare a fourth story

[Duplicate and date the weather story for review](../videos/tide-table-weather.mp4)

In **Posts**, open **More actions** for **A fan in the sand** and choose **Duplicate as draft**. Use **Quick edit** on the copy. Leave the original alone.

| Field | Value |
| --- | --- |
| Title | The vanishing light |
| URL slug | `the-vanishing-light` |
| Excerpt | By seven the lighthouse had gone. I could still see its reflection. |
| Featured image | Choose **Replace** and pick the cove from About. |
| Image description | A red boat pulled up beside the cottages and a winding path to the lighthouse above Inish Bay. |
| Publish date | 25 June 2026 at 09:00 UTC |
| Status | In review |
| Details → note | No. 04 / Weather |
| Details → byline | By Kit Orr |

Save and open **The vanishing light**. The copied shell essay is still in the body. Keep the header, footer and **Field journal** section.

## Write and review the copy

[Edit the essay and ask a question about a passage](../videos/tide-table-review.mp4)

1. Expand **Field journal** and choose **Select multiple layers**. Leave the first paragraph alone. Select the five other paragraphs and one heading. Check that **6 selected** appears before clicking **Delete layers**.
2. Double-click the remaining paragraph. Select the text and type the two paragraphs below. Press **Enter** between them and **Escape** at the end. Wait for **Saved**.

> At seven the fog took the lighthouse. For half a minute its reflection stayed in the water, trembling beside the red boat.
>
> I drew the boat. By the time I had finished the rope, the lighthouse was back and the boat had gone.

3. Double-click the opening words and select the first paragraph’s text. Use **Command + Option + M** on Mac or **Ctrl + Alt + M** elsewhere to open [Editorial notes](../publishing/collaboration.md#page-and-block-notes). Under **Attach to**, check for **Selected text** with the quote.
4. Type “Is the red boat clear enough in the print?” and choose **Add note**. The question is private to editors. The public site still has three stories.

## Publish the next edition

[Resolve the note and publish a new lead story](../videos/tide-table-next.mp4)

Check the picture in the preview and resolve the note once you’re happy with it. In **Pages**, choose the settings beside **The vanishing light**. Under **Publishing**, set **Status** to **Ready for publication** once approved and save. Choose **Publish → Publish post**. Open the live story and follow **Latest**. The cove should lead and the oystercatchers should have moved into **Earlier notes**.

### Invite a reader to comment

[Review a reader’s comment](../videos/tide-table-comments.mp4)

Try this optional exercise on the practice journal after publishing. In **Posts**, open **Quick edit** on a field note. Under **Publishing → Discussion**, choose **Allow comments**. Save and publish the site. Keep the default moderation setting on.

1. Open the story in a private window and post “I counted three birds by the cove.” Check that the form explains the comment is awaiting moderation.
2. Back in **Comments → Pending**, check the queue. The film uses 21 extra practice comments to show a second page. If you have several pages, select **Approve** in **Bulk actions**, choose **Review all** with the matching count, then **Cancel** without confirming. To find the one you want, choose the story under **Entry**, search for `cove` and choose **Filter**.
3. Tick the reader’s comment, choose **Approve** from **Bulk actions** and click **Apply**. Check the name and message in the preview before confirming. Reload the public story to see the comment.
4. For a busy journal, [review matching comments across pages](../publishing/discussion.md#review-a-busy-queue). To finish the exercise, move the test comment to **Trash**, restore **Close comments** on the story and publish again.

## Compare three bird counts

The extra chapters use [plugins included with Plinth](../developers/extensions.md#included-plugins) from v0.2.0 onwards. If you started with v0.1.1, [upgrade your practice project](../operations/hosting.md#updates) before continuing.

[Add a chart to Mara’s field note](../videos/tide-table-charts.mp4)

Use the finished first edition. Mara saw two oystercatchers on the ledge on 18 June. For this exercise, give her two earlier counts from the same spot. The first two numbers are invented for the workshop.

1. On the dashboard, open **Plugins** and choose **Activate** beside [Plinth Charts](../plugins/charts.md). Open **Posts → A whistle on the rocks**.
2. Select **Field journal** in **Layers**. Choose **Insert**, set **Block placement** to **Inside Field journal**, search for **Charts** and add **Plinth Charts**. Look for the chart below the last paragraph, above **More from the shore**.
3. In **Content**, keep **Chart type** at **Bar** and **Data source** at **Manual values**. Enter “Birds on the ledge” as **Chart title** and “Oystercatchers” as **Series name**. Leave **Unit** and **Second series name** empty.
4. Under **Data points**, expand **May** and choose **Remove point 5**, then **Remove point 4** to drop April. Expand the three remaining rows and replace **Category** and **Value** using the table.

| Category | Value |
| --- | ---: |
| 4 June | 5 |
| 11 June | 8 |
| 18 June | 2 |

5. Set **First color** to `#b73c1a`, the rust colour of the journal’s initials. Open **Preview**. Select the middle bar for 11 June, then press **Right arrow**. The count should change from eight to the pair in Mara’s story.
6. Switch to **Mobile** and open **View data table**. Check all three dates and counts. Return to **Desktop**, then choose **Exit preview → Publish → Publish site** to release both the plugin and the edited story.
7. Follow **View live site**. Scroll to the end of the essay and select **18 June**. The chart belongs to this story. The other two posts still use the original field note layout.

## Keep a field notebook

[Find the shell story and make a sketching checklist](../videos/tide-table-readers.mp4)

A reader remembers a shell in the sand. Help them find Mara’s drawing, then invite them to sketch a place they know. This lesson starts with the journal’s three original stories and the bird count chart.

1. Open **Home** in the builder. Expand **Earlier notes** in Layers and select **Earlier field notes**. Under **Content → Query**, set **Visitor filters** to **Search and sort**. Leave **Skip** at `1` so the lead stays separate.
2. Choose **Preview** on desktop. In **Search titles**, enter `sand`. **A fan in the sand** should be the only earlier note left. Select **Reset** to bring both stories back. The [filters](../design/templates.md#filter-a-post-list) work within this list.
3. Exit Preview. Open **Pages → About** and select the paragraph beginning “The name came from our kitchen table”. Choose **Insert**, set **Block placement** to **Before Paragraph**, then find and insert [Reading preferences](../editor/reading.md).
4. Under **A page of your own**, select the paragraph beginning “Choose a place you pass often”. Choose **Insert → After Paragraph** and add **List**. Open **Content** and replace the sample text with these three lines.

   - Sketch one thing on the shore
   - Note the time and the first sound
   - Draw it again tomorrow

5. Turn on **Track checklist progress**. Choose **Preview → Mobile**. Try **130%** and **Higher contrast**, then **Reset**. Scroll down and tick the sketch. Look for **1 of 3 complete**.
6. Return to **Desktop**, exit Preview and choose **Publish → Publish site** to release both pages. Open **View live site**. On About, try **115%** and reset the text size. The [checklist](../editor/checklists.md) starts at zero, even though you ticked a step in Preview.
7. Tick the first two steps. In the checklist, select **Remember on this device** and refresh the page. You should still see **2 of 3 complete** in this browser. Follow **Earlier notes** in the header and set **Sort by** to **Oldest first**. The shell story comes first.

In the handbook’s **View site** preview, you can try the filters, text controls and ticks. The option to remember choices is available on your published practice site. See [reading preferences](../editor/reading.md) and [filtering a post list](../design/templates.md#filter-a-post-list).

## Help readers find a field note

[Choose a search title and check the shared story](../videos/tide-table-seo.mp4)

A reader looking for oystercatchers might pass over a title like *A whistle on the rocks*. Give the search result a more descriptive title while keeping Mara’s original heading on the page. The enhanced project file includes Mara’s publisher details and the story’s metadata. It leaves the public address blank so you can use your own site.

1. Open **Settings → General**. The lesson uses `https://tidetable.example` as a sample **Public URL**. On a real site, enter your own public address. Leave this field blank to use the local server address during practice.
2. Under **Search identity**, choose **Person** for **Publisher type**. Enter `Mara Bell` as **Publisher name** for this edition. Choose **Save changes**.
3. Open **Posts → A whistle on the rocks**. In the builder, select **Pages**, then the three dots beside the story. Open **SEO**. The first preview uses the post’s excerpt.
4. Enter `Oystercatchers in Inish Bay | Tide Table` in **Search title**. For **SEO description**, use “Mara sketches two oystercatchers as the tide rises over their rocky ledge.”
5. Leave **Canonical URL** blank so this original story keeps its own preferred address. Leave both boxes clear. Check for **Sitemap** and **BlogPosting** under **Publishing checks**.
6. Expand **Focus phrase**. Enter `oystercatchers` and check which parts of the story use that word. Close it and switch to **Social share** to see the illustration and new words. Open **Sharing text** and set **Social title** to “Two birds and a rising tide”. The picture stays put. The new headline appears on the share card.
7. Choose **Save**, then **Preview → Mobile**. The original heading and excerpt still appear beneath the print. Return to **Desktop**, exit Preview and choose **Publish → Publish site** to release the publisher details alongside the post.
8. Open **View live site**. Check the new title in your browser tab and the original title on the page. See [Search previews and structured data](../publishing/seo.md#check-the-published-result) to verify the canonical address and publisher in the published source.

### Try a second sharing card

[Give every story a sharing card](../videos/tide-table-sharing.mp4)

Give pages without artwork a picture for social networks. In **Settings → General → Search identity**, choose `tide-table-cove.webp` as the **Default sharing image**. For **Sharing image description**, enter “A red boat beside the cottages below the lighthouse at Inish Bay.” Save the settings.

Compare **About** and **A whistle on the rocks** in **SEO → Social share**. About should show the cove. The post keeps its own oystercatchers. Choose **Publish** and review the settings change, then **Publish site** to release the default. It is included in `with-plugins.json`.

## Chart a public field with a project plugin

[Chart a public field with a project plugin](../videos/tide-table-plugin.mp4)

How long did Mara and Kit spend sketching? Give two stories a sample time and compare them on **About**. This time the chart reads numbers from the posts. Use a disposable copy of the [first edition](#check-the-first-edition) on Plinth v0.4.0 or later. Start with `site.json` from the journal download so the included chart is inactive.

### Install the project copy

In the handbook, open [Install the chart](../developers/plugin-api.md#install-the-chart) and choose **Download StudioChart for API 1**. Save `studio-chart.zip` beside the `tide-table` folder. Project plugins run code on your server. Read both TypeScript files and install only code you trust.

Stop the server with **Ctrl + C**. In the `tide-table` directory, list the files in the ZIP. The commands below use the same macOS terminal as the first lesson.

```sh
unzip -Z1 ../studio-chart.zip
```

In the project’s `plugins/` directory, check that `StudioChart.ts`, `charts/plot.ts` and `charts/LICENSE.txt` are all free paths. Include the second extraction command even if you followed the recording. It keeps the chart licence beside the helper and leaves the site’s own licence alone. The first two lines of `StudioChart.ts` should import from the public package `plinth-cms` and the local helper `./charts/plot.ts`.

```sh
unzip -n ../studio-chart.zip 'plugins/*'
unzip -n ../studio-chart.zip LICENSE.txt -d plugins/charts
head -n 2 plugins/StudioChart.ts
npm run typecheck
```

When the prompt returns without errors, run `PORT=4097 npm start`. Open [Plugins](http://127.0.0.1:4097/admin/plugins). Two rows say **Plinth Charts**. Choose **Activate** on the row marked **Project file**. Leave **Included with Plinth** inactive.

### Add the times and check the live chart

1. In **Posts**, choose **Quick edit** beside **A whistle on the rocks**. Open **Details → Custom fields → Add a field**. Enter `minutes` on the left and `12` on the right. Choose **Save**.
2. Repeat for **The floating forest** with `minutes` and `20`. Enter only the number. Leave **A fan in the sand** unchanged.
3. Open **Pages → About**. In **Layers**, select **Field journal**. Choose **Insert**, check **Block placement** says **Inside Field journal**, then find and add **Plinth Charts**.
4. Open **Content**. Enter `Sketch time` as **Chart title** and `Minutes` as **Series name**. Keep **Chart type** at **Bar**.
5. Change **Data source** to **Public entries**. Leave **Content type slug** at `post` and enter `minutes` in **Numeric field key**. Look for two bars. The shell story has no time to plot.
6. Choose **Publish → Publish site** to release the plugin, both post edits and the About page together. Open **View live site** and scroll to **Sketch time**. Select the second bar for **The floating forest**. Press **Left arrow** to move to the bird story. Open **View data table** and check that the two rows show 12 and 20 minutes.

### Check the chart stylesheet

[Measure the first download and the return visit](../videos/tide-table-network.mp4)

1. On Plinth v0.7.0 or later, open the published homepage in a fresh private window. In your browser’s developer tools, open **Network**. Leave **Disable cache** unticked, keep the log across navigations and filter by `StudioChart.css`. The film shows the browser’s resource timings in a workshop panel.
2. Open **About**. Look for the file under the versioned `plugins/` path. Note the transferred size. Choose **Latest** to return home. This page has no chart, so it doesn’t request the stylesheet.
3. Follow **About** again without forcing a reload. Check for the same path with a cache label or zero bytes transferred. Select the second bar to confirm the chart still responds.

### Read the story links

[Trace the first bar to its story and date](../videos/tide-table-links.mp4)

Try this on the practice project with v0.7.0 or later. The film uses a workshop editor and terminal. Use your usual editor for the same changes.

1. Read the [public entries example](../developers/plugin-api.md#read-public-entries). Stop the server. In the practice project’s `plugins/` folder, open `StudioChart.ts` and find `publicEntries` in `chartData`. Inside the query object, add `, details: true` after `fields:keys`.
2. In the `for(const row of rows)` loop, insert `if (!data.length) console.log(row.url, row.date, row.fields.minutes)` on a new line before `const values=row.fields`. This prints the row while the chart has no points. You can also inspect the first row in your debugger.
3. Save and run `npm run typecheck` from the project folder. Restart with `npm start`. In the terminal, look for `/a-whistle-on-the-rocks`, the publication date and `12`. The supplied draft uses 18 June 2026. Your own dates and order may differ.
4. Open the printed path on your local site. Check the story title and date. On **About**, the first bar should still show 12 minutes for that story.
5. Stop the server, remove the temporary line and the extra query option, then save. Run `npm run typecheck` and start the server again. The printed row should be gone.

### Recover the chart without publishing the next edit

Try this only on the disposable local copy from the previous lesson. You’ll take the journal offline briefly. Keep the original ZIP and leave the included chart inactive.

1. Note the latest number under **History → Published versions**. In **Posts → The floating forest → Quick edit**, change `minutes` from `20` to `21` and save. Leave it unpublished. The [live About page](http://127.0.0.1:4097/about) should still show 20.
2. Stop Plinth with **Ctrl + C**. In the practice project, move `StudioChart.ts` from `plugins/` to a free spot outside that directory, such as `StudioChart.ts.hold` in the project root. Keep the helper and licence in place. Run `PORT=4097 npm start`.
3. Refresh About. Expect a temporary maintenance page and [readiness](http://127.0.0.1:4097/api/ready) showing `{"ready":false}`. Open [Plugins](http://127.0.0.1:4097/admin/plugins) as an administrator. Find **StudioChart**, **Project file** and **missing browser module**.
4. Stop Plinth, move `StudioChart.ts` back to `plugins/` and restart with the same command. Check that readiness is true. Open **Sketch time → View data table** on About. Look for 12 and 20 minutes, then check that Quick edit still says 21 and the published version number hasn’t changed.

For a temporary rendering failure that has cleared, choose **Retry live release** in **Plugins** and repeat the checks in step 4. This can help after the [last scheduled change](../operations/troubleshooting.md#retry-a-failed-live-release). Retry cannot load a restored file. That takes a restart.

## Copy the layouts

Expand a layout and copy its entire contents. Use each layout only on its matching new entry. Home includes the shared header and footer.
