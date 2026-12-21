# Build Morrow Bakehouse

Design a neighbourhood bakery with a shop window, a bake list and a visitor guide. Learn how to change one header across three pages and keep a two-column layout readable on a phone.

## Create a blank site

[Create a blank site](../videos/practice-create.mp4)

Use [Set up a practice site](practice-site.md#morrow-bakehouse) to create the project. This tutorial uses the blank starter and native CSS. The bakery, address and contact details are fictional.

```sh
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz morrow --starter blank --css native --name "Morrow Bakehouse" --yes
cd morrow
PORT=4095 npm run dev
```

Open [the local builder](http://127.0.0.1:4095/admin). Look for **Morrow Bakehouse** in the toolbar and **Start designing Home** on an empty canvas. The project is unpublished.

## Bring in the photographs

[Add the photographs and choose your colours](../videos/morrow-photos.mp4)

Download the project at the top of this page. Unzip the kit into a separate folder beside `morrow` called `files`. Stop the server using **Ctrl + C**. In your project make sure the three files inside `files/uploads` end up directly inside `data/uploads`. The macOS terminal commands below assume the two folders sit side by side.

```sh
mkdir -p data/uploads
cp ../files/uploads/*.webp data/uploads/
ls data/uploads
PORT=4095 npm run dev
```

You should see a loaf, cardamom knots and a baker at the bench in **Media**. Keep the names intact so the layouts can find them. Leave `site.json` aside to follow the build. To start with the finished site, follow [Open the finished version](practice-site.md#open-the-finished-version).

## Set the colours and type

In **Appearance**, keep the Forma theme. In **Global styles**, set the heading font to Georgia and the body to Inter. Use `#fff8ed` for Background and `#7f281c` for both Text and Accent. Choose **Save changes** and return to the builder.

## Build the shop window

[Build and size the shop-window heading](../videos/morrow-frame.mp4)

We’ll use a starter frame for the parts you’ll reuse, then build the missing section in the visual editor. Have this guide and the builder open side by side.

1. Jump to [Copy the layouts](#copy-the-layouts) below. Expand **Home frame** and choose **Copy layout**. If your browser selects the text instead, use **⌘ + C** or **Ctrl + C**.
2. Back in the builder, make sure you’re on the empty **Home** page. Open **Morrow Bakehouse → Code editor**. Select the entire **Block JSON** field, including the two brackets, and paste the layout. This replaces all the blocks on this page.
3. Choose **Check blocks**. When you see **Blocks checked. No changes saved.**, choose **Apply changes**. Wait for **Saved**. If the check fails, copy the full array again. Keep `site.json` for the separate whole-site import.
4. In **Layers**, expand **Bakery window** and select **Welcome**. The pink area is a [two-column grid](../editor/grid.md). Welcome is a stack in the left column. Its first child is a small label. Choose **Insert → Heading** to add a second child.
5. In the inspector, open **Content**. Replace **New heading** with the following two lines in one field. Under **Structure**, set **Heading level** to **H1**.

```text
Bread worth
rising for.
```

![The shop window with the two-line H1 selected in Welcome and the desktop typography settings open](../images/morrow-heading.jpg)

In **Style → Typography**, set **Size** to `69`, **Line height** to `98` percent, **Tracking** to `-2.5` and **Weight** to **Regular**. The heading inherits Georgia from the global styles. Switch to **Mobile** and set **Size** to `52` and **Tracking** to `-1.6`. Return to **Desktop**. You should see `69` again. See [Responsive design](../editor/responsive.md) for how values carry between sizes.

## Add the invitation and the loaf

[Add the text, button and loaf](../videos/morrow-invite.mp4)

Select **Welcome** again before inserting each text block. The new block goes at the bottom of the selected stack.

1. Choose **Insert → Paragraph**. In **Content**, enter “Sourdough, cardamom knots and a pot of coffee on the corner of Mill Lane.” In **Style**, set **Size** to `15`, **Line height** to `155` percent and **Max width** to `420`. On **Tablet**, change **Size** to `16`. Return to Desktop.
2. Choose **Welcome → Insert → Button**. In **Content**, enter “See the bake list”. Set **Destination** to `/bake-list` and leave **Show arrow** on. We’ll create this page next.
3. In **Style**, set **Text color** to `#fff8ed` and **Background** to `#7f281c`. Open **Spacing** and **Border & shadow**. Keep the padding sides unlinked. Enter the padding in top, right, bottom, left order.

| View | Size | Padding | Radius |
| --- | --- | --- | --- |
| Desktop | 13 | 12, 22, 12, 22 | 45 |
| Tablet | 15 | 14, 21, 14, 21 | Inherit |

4. Back on **Desktop**, select **Bakery window** itself, one level above Welcome. Choose **Insert → Image**. In the inspector choose **Replace image** and select **morrow loaf**. Use **Fit → Cover** and the square **1:1** aspect ratio.
5. Set **Alternative text** to “A scored sourdough loaf and a thick slice on a blue striped cloth.” On Mobile the picture should sit below the button. If it’s underneath the button on desktop too, check that the image and Welcome are siblings inside Bakery window. Use **Layers** to move the image out one level.

![The phone layout with the loaf below Welcome, selected as the second child of Bakery window](../images/morrow-mobile.jpg)

## Make the bake list and visitor guide

[Create the bake list and visitor guide](../videos/morrow-pages.mp4)

Open **Pages → New page** on Desktop. Add the following pages one at a time. The slug is the part after the initial slash in each link. Keep **Parent page** at **None** and **Template** at **Default layout**.

| Title | URL slug | SEO description |
| --- | --- | --- |
| Bake list | `bake-list` | See today’s loaves, buns, prices and baking times at Morrow Bakehouse. |
| Visit us | `visit` | Find Morrow Bakehouse on Mill Lane and check opening hours, access and large orders. |

1. In **Publishing** choose **Ready for publication**, keep **Visibility** at **Public** and leave the publish date empty. Under **SEO**, paste the matching **SEO description**. Choose **Save**.
2. Back in this guide, copy **Bake list**. On the new Bake list page, use **Code editor** to replace the current array. **Check blocks → Apply changes** puts the two counters on the canvas. The header and footer that Plinth copied from Home disappear for now.
3. Try a price change. Select **£4.80** beside Morrow sourdough and open **Content**. Enter `£5.00` and click outside the field. Check that only the sourdough price changes. Choose **Undo** to restore `£4.80`.
4. Create **Visit us** the same way. Its slug is `visit`. Apply the **Visit us** layout. **See opening hours** points to `#hours`. On that page, select **Hours** under **Plan your visit**. Its **Settings → Anchor ID** should read `hours`, without the hash.
5. In **Pages → Page settings for Home → SEO**, set **SEO description** to “Neighbourhood bread, buns and coffee in Bristol. Open Wednesday to Sunday from 8 am.” Choose **Save**.

## Share the menu and publish

[Share the menu, preview on a phone and publish](../videos/morrow-live.mp4)

1. On Home, select **Header** in **Layers** and choose **Share header site-wide**. Check the confirmation names two other layouts. Choose **Share header**. Repeat for **Footer** using **Share footer site-wide** and **Share footer**.
2. Open **Bake list** under **Pages**. Check the logo and navigation sit above the two counters, with the red footer at the bottom. The [linked sections](../design/patterns.md#share-headers-and-footers) let you update all three pages from one place.
3. Choose **Preview → Mobile**, then open **Menu**. You should see Home, Bake list and Visit us. Close the menu, switch back to Desktop and exit the preview.
4. Choose **Publish**. Check that Home, Bake list and Visit us are ready in the [publication review](../publishing/publishing.md#review-a-site-release). Read the paths and shared changes, then choose **Publish site**. Open **View live site**. From Home, follow **See the bake list → Find the bakehouse → See opening hours**. Check the address and hours are visible. Click the Morrow logo to return Home.

Before using the site for a real business, replace the example address, email, hours, prices and allergen information. Set up an [owner account](../start/quickstart.md#create-an-owner) before making the editor accessible to others.

## Take bakery enquiries

[Take bakery enquiries](../videos/morrow-forms.mp4)

Morrow puts out a second tray of focaccia at 11 am. Would Saturday visitors come in for the first tray or wait for the second? Ask them on **Visit us**. Keep the email link for large orders. This form helps the bakers plan how much to make, without reserving any bread.

Start with the finished Morrow site. This lesson uses the [included Forms plugin](../developers/extensions.md#included-plugins) in v0.2.2 or later. If you started with an earlier version, [upgrade your practice project](../operations/hosting.md#updates) first.

1. Open **Plugins** and choose **Activate** beside **Plinth Forms**. Choose **Configure Plinth Forms**. Under **Contact instructions when the inbox is full**, enter “Email hello@morrow.example instead.” Choose **Save settings**. Use a public address you monitor on a real site.
2. Open **Pages → Visit us**. In **Layers**, select **Enquiries**, the yellow section just above the footer. Choose **Insert**, search for **Plinth Forms** and insert it below the email link. Open **Content**. Set **Form title** to “Saturday collections” and **Introduction** to “Help us plan the bake. Your choice won’t reserve any bread.” Leave **Save responses in the inbox** on.
3. Under **Questions**, change the first **Question** to “Which bread would you collect?” In **Choices, one per line**, replace the sample answers with the three lines below. The follow-up and result open with their old workshop answers marked **(unavailable)**.

```text
Morrow sourdough
Rye tin
Focaccia
```

4. In the second question, **Preferred time**, change **Question** to “Which tray would you prefer?” Enter `8 am` and `11 am` on separate lines. Keep both questions set to **Choose one** and **Required**.
5. In **Show only for earlier question**, select **Which bread would you collect?** Set **Selected choice** to **Focaccia**. The other two breads won’t need a collection time.
6. Under **Results, first match wins**, select the same question and choice in **Question to match** and **Selected choice**. Set **Result message** to “Thanks. That helps us plan the two focaccia trays.” The form should reappear on the canvas.
7. Set **Default result** to “Thanks. That helps us plan Saturday’s loaves.” Change **Finish button text** to “Send my choice”.

Choose **Preview** on Desktop and select **Focaccia**. Check both tray times appear. Switch to **Mobile**, choose **Focaccia** again if needed, then select **Rye tin**. The time question disappears. Choose **Send my choice** to see the reply for loaves. Preview saves no answers.

Return to **Desktop**, exit Preview and choose **Publish → Publish site** to release the plugin and page together. On your local practice site, open **View live site** and send one sample response for **Focaccia → 11 am**. Back in **Plugins**, choose **Responses** beside **Plinth Forms**. Look for **Saturday collections**, **Visit us** and both answers in the [response inbox](../plugins/forms.md#review-and-remove-responses). The handbook preview lets you try the questions without adding an inbox entry.

If this is your first response, the shared count reads **1 of 100 responses**. Choose **Export responses (JSON)** and open the downloaded file to check the bread and time. The sample stays in the inbox. All the bakery’s forms share those 100 slots. At 90, **Dashboard** warns administrators. At 100, visitors see that their choice was not saved and can use the bakery email address you entered.

## Repair the bakery form

[Repair the bakery form](../videos/morrow-repair.mp4)

Try a wording change on your local practice site. Both the tray question and the thank-you message depend on the name of the bread question.

1. On **Visit us**, select **Saturday collections** and open **Content**. Change the first **Question** from “Which bread would you collect?” to “Which bread will you collect?” Keep the three choices.
2. Look for **(unavailable)** in the tray question and the result. The draft can save, but you can’t publish the broken conditions. The live form still uses the original wording.
3. In **Show only for earlier question**, select **Which bread will you collect?** Under **Results, first match wins**, select it again in **Question to match**. Check that **Selected choice** reads **Focaccia** in both places. The form returns to the canvas.
4. Choose **Publish → Publish site**. Open the live **Visit us** page, check the new wording and send **Focaccia → 11 am**. Check for the thank-you message about the two trays and the new question in **Plugins → Responses**.

## Email the bakery owner

[Email the bakery owner](../videos/morrow-mail.mp4)

Finish [Take bakery enquiries](#take-bakery-enquiries) first. Leave **Save responses in the inbox** on for **Saturday collections**. Morrow’s owner wants a reminder to check the bake list. The choices stay in Plinth.

### Set up delivery

Mail is optional. The film shows example settings in a simulated terminal. The practice site captures the real notification on the same computer, without contacting a mail provider. You can keep using **Plugins → Responses** on your local project.

For a hosted primary site, ask the operator to follow [Transactional mail](../admin/mail.md#operator-setup). Create the owner first and check the email address on that account. The operator sets the HTTPS origin, an approved sender and the provider’s SMTP host in the service environment. The example uses `tls` on port `465`. If your provider requires STARTTLS, choose `starttls` and its port, usually `587`.

Keep `PLINTH_SMTP_USER` and `PLINTH_SMTP_PASSWORD` in the hosting service’s protected settings. Restart Plinth after changing the environment. If the site already uses the local sendmail option, keep that setup. Choose just one delivery method.

### Send a practice choice

1. Sign in as an administrator. Open **Settings → General** and scroll down to **Email notifications**. This section appears on a hosted primary site with mail configured. If the Forms option is missing, check that **Plinth Forms** is active in the draft.
2. Tick **Email the owner when Plinth Forms receives a response**. Choose **Save changes**. Open **Dashboard → Publish site**, review the release and confirm **Publish site**.
3. Choose **View site → Visit us**. Under **Saturday collections**, select **Focaccia → 8 am** and choose **Send my choice**. Use the published page for this test. Preview leaves the inbox untouched and sends no email.
4. Look for **New Plinth Forms response** at the owner’s saved address. The message leaves out the bread and time. Follow the link and sign in if asked. Check the response shows **Focaccia** and **8 am**. Select just the practice response and choose **Delete selected** when you have finished.

Plinth attempts one ordinary notice per five minutes. From 90 responses, a new choice triggers **Plinth Forms inbox capacity warning** instead, with its own five-minute limit. If a message goes missing, open **Plugins → Responses** beside **Plinth Forms**. Plinth saves each accepted response before trying to send a notice. Check the [inbox and its limits](../plugins/forms.md#review-and-remove-responses) regularly.

## Protect the bakery form

[Protect the bakery form](../videos/morrow-protection.mp4)

Start with [Take bakery enquiries](#take-bakery-enquiries). You can skip the email lesson. The Morrow download works with local checks and needs no provider account. The video uses the real Plinth editor, published form and inbox. A local simulation supplies the two verification outcomes. The **Offline practice** controls appear only in the recording.

### Try local checks first

1. Choose **Pages → Visit us**. Scroll to the yellow **Enquiries** section and select **Saturday collections**.
2. Open **Content**. Keep **Save responses in the inbox** on. Under **Spam protection**, choose **Local checks and honeypot**. This is the default. Visitors see the bread question as usual. Plinth rejects submissions that fill an extra hidden field and limits repeated attempts.
3. Try **Preview → Rye tin → Send my choice**. Check you see the preview message and no tray question. Exit preview. Keep this setting if the bakery wants no external checks. Publish and send a sample from the live page to test the inbox.

When you send the sample in step 3, try the keyboard. Tab to **Send my choice**, look for a clear outline around the button and press Enter to send. If you host the bakery behind a reverse proxy, review [visitor addresses](../operations/hosting.md#visitor-addresses-behind-a-proxy) before opening the form to customers. By default, visitors through one proxy share its allowance. From v0.6.0, the local check also limits repeated accepted answers over ten minutes, especially once 90 spaces are occupied. [Check the limits](../plugins/forms.md#limits) and give customers another way to reach the bakery. A refused response stays in the form.

### Choose an extra check

The film shows **Google reCAPTCHA v2**, **hCaptcha** and **Cloudflare Turnstile** in the same selector, then uses Turnstile for the bakery. You can explore the selector without keys. Switch back to **Local checks and honeypot** before publishing if you have no provider account.

For a real deployment, ask the operator to register the published hostname with the chosen provider. For Turnstile, set `PLINTH_TURNSTILE_SITE_KEY` and `PLINTH_TURNSTILE_SECRET` in the host’s protected environment and restart Plinth. Keep the secret off the page. The [provider table](../plugins/forms.md#add-an-external-check) gives the matching variables for Google’s v2 checkbox and hCaptcha.

Choose **Cloudflare Turnstile**, wait for **Saved** and review the text around the form. Explain who provides the check, link to your privacy information and keep an alternative contact method such as the bakery’s email link. Preview still lets you finish without contacting the provider. Choose **Publish → Publish site** when the keys and notice are in place.

### Check what reaches the bakers

1. Open **View live site** on **Visit us**. Choose **Focaccia → 11 am**. **Send my choice** stays disabled until the check is complete.
2. Choose **Load Cloudflare Turnstile**. The real service supplies its own widget. Follow its instructions and send the choice.
3. In the recording, the server rejects the first example. The form keeps the bread and time selected. If this happens on your site, complete a fresh check and send again. Look for the message thanking you for helping to plan the two trays.
4. Open **Plugins → Responses** beside **Plinth Forms**. Check there is one new response for **Focaccia** and **11 am**. The rejected attempt adds no row. The check token never appears in the inbox. Select the practice response and choose **Delete selected** to tidy up.

If the widget won’t load, see [Test the form](../plugins/forms.md#test-the-form). To stop using the provider, change the block back to local checks and publish before removing its keys.

## Review storage and keep recent responses

[Review storage and keep recent responses](../videos/morrow-retention.mp4)

Can you remove the bakery’s first release and keep the new Saturday collection choice? Use a disposable local copy after [Take bakery enquiries](#take-bakery-enquiries). The video starts with two releases, one before the form and one after. If you removed the sample, send **Focaccia → 11 am** once from the published **Visit us** page.

1. As an administrator, open **Tools → Site health → Run checks**. Find **Release history** and follow **Storage and retention** to the panel shown in the video. Leave every field blank and choose **Preview cleanup**. Check **Releases** and **Form responses**. The message **No records selected for deletion** means you’re just checking storage.
2. [Back up the site and test a restore in a separate directory](../operations/backup.md). Check what you need to keep and [export any responses you still need](../plugins/forms.md#review-and-remove-responses). Stop at the preview if you haven’t verified the backup.
3. Set **Releases to keep** to `1` for the latest edition. Leave **Revisions to keep per entry** blank to keep every revision. From v0.5.0, leave the extra **Recovery copies to keep** field blank too. This keeps the [saved drafts](practice-site.md#recover-a-saved-draft) from any replacements. Enter `7` in **Days of responses to keep** and choose **Preview cleanup** again.
4. Check the cutoff for all form inboxes. Plinth keeps today and the previous seven complete UTC days. Only responses received before the displayed cutoff can appear on the list. Check each ID, time and size. In the video, only **Release #1** appears. If a revision appears, check its saved title and entry ID. Clear **Revisions to keep per entry** and preview again to keep it. Stop if anything else looks unexpected.
5. On the disposable copy, tick **I have reviewed these records and approve their permanent deletion** and choose **Delete listed records**. If the data changes, preview again. Check that one release remains and the response count is unchanged.
6. Open **Plugins → Responses** beside **Plinth Forms**. Check for **Focaccia** and **11 am**. Look at the live **Visit us** page, the draft and its [revision history](../publishing/revisions.md).

[Cleanup](../operations/limits.md#storage-and-retention) runs once. It leaves the draft, live site and photographs in place. Review [trashed media](../publishing/media.md) separately. Protect the backup because it still contains the old release.

## Check the bakery’s storage

[Check the bakery’s storage](../videos/morrow-health.mp4)

Can you find an earlier page title without deleting a revision? Use a fresh local copy of the [finished bakery](practice-site.md#open-the-finished-version) with `site.json`, all three photographs and one published release. Leave the previous cleanup exercise on its own copy.

In **Pages → Quick edit**, change **Bake list** to **Saturday bakes**. Keep the slug `bake-list` and save. Open the renamed page and choose **Publish → Publish page**. Rename it again to **Weekend bakes** and save this time without publishing. Start the video from the dashboard.

1. Open **Tools → Site health → Run checks**. Find **Saved draft**. The byte count includes all three pages and their shared settings. Removing revisions won’t help a draft approaching 32 MiB.
2. Find **Release history**. Publishing one page added a second full snapshot. Compare the total retained with the last 30 days and the latest release. On a new practice site, the first two figures should match.
3. Expand **Passed** and find **Backup originals**. Expect three uploads. A missing original can appear under **Needs attention** even if visitors can see every photograph on the site. Check **Media → Trash** too. Restore any missing originals and [test a separate restore](../operations/backup.md#restore-to-a-new-location) before deleting history.
4. Follow **Storage and retention** beside **Release history**. Choose **Preview cleanup** with all four fields blank. Then enter `1` in **Revisions to keep per entry** and preview again.
5. Look below the totals for **Bake list**. Its revision number identifies the saved version. The entry ID, `morrow-bake-list` in the video, stays with the page through both renames. Check the time and size. Your revision number and totals may differ.
6. Leave the approval box empty. Clear the number and choose **Preview cleanup** again. Check for **No records selected for deletion**. The live page, draft and history are unchanged.

### Check an interrupted upload

[Check an interrupted upload](../videos/morrow-uploads.mp4)

The film uses an extra copy of the loaf photo called `morning-loaf.webp`. A test transfer pauses after 64 KiB and then disconnects. The three project originals stay in place. You can follow the checks without interrupting a real upload.

1. Open **Tools → Site health → Run checks**. If **Temporary uploads** appears, let active transfers finish, then choose **Run again**. A partial file is outside the media library.
2. If the warning stays, ask the operator to [inspect temporary uploads with Plinth stopped](../operations/health.md#temporary-uploads). Leave files alone while anyone could still be uploading.
3. Open **Media** and search for the missing filename. In the film, `morning` finds no completed copy. If the photo is missing, clear the search, choose **Upload files** and select the original once. Check the name and preview before adding it to a page.

## Copy the layouts

Start with **Home frame** for practice. **Home** contains the complete page for comparison. **Bake list** and **Visit us** leave room for a shared header and footer. Copy only one layout at a time.
