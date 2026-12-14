# Build Romy Park, an illustrator’s portfolio

Design a two-page portfolio on a blank canvas. Build the menu, set the type, arrange two prints in a gallery and give visitors a way to commission a piece. Every step uses Plinth’s visual controls.

Start in a fresh [Plinth installation](../start/quickstart.md). Choose **Blank**, **Native CSS** and the **Forma** theme. Open the builder. You should see **Start designing Home** with nothing under Home in Layers. If you already have a site, use a separate project for this exercise.

## Choose the colours and upload the art

[Start with an empty canvas](../videos/romy-start.mp4)

1. Click the **Plinth** logo at the top left to open the dashboard. In **Settings → General**, set **Site name** to **Romy Park** and **Tagline** to **Paper artist and illustrator**. Choose **Save changes**.
2. Open **Appearance**. Scroll to **Global styles** and set both **Heading font** and **Body font** to **Inter**.
3. Set **Background** to `#fff9ed`, **Text** to `#192664` and **Accent** to `#2144ca`. Watch the sample change to dark blue on ivory. Choose **Save changes**.
4. Unzip the artwork from this page. In **Media → Upload files**, select all three pictures inside **uploads**. You should see a hare, a swimmer and a jug of tulips. You can substitute three landscape pictures of your own.

## Make the pages and menu

[Create About and link both pages](../videos/romy-pages.mp4)

1. Open **Pages**. Keep Home at the root of the site. Choose **New page** and enter **About**. Leave the slug empty and keep **Default layout**. Plinth makes the address from the title.
2. Under **Publishing**, choose **Ready for publication** and **Close comments**. Leave visibility at **Public**. In **SEO → SEO description**, type “Meet Romy Park, a Brighton paper artist making illustrations for books, magazines and posters.” Choose **Save**.
3. About opens in the editor with a title and a sample paragraph. Leave them for now. Click the Plinth logo, then **Navigation**.
4. In **Main navigation**, choose **Add entry**. Leave **Home** selected, change **Link label** to **Work** and choose **Save link**. Add a second entry, select **About** and save the link. Using entries keeps the links connected if you change the page addresses.
5. Keep **Use for primary navigation** checked. Choose **Never** for **Show menu button**. Both names are short enough to stay visible on a phone. Choose **Save menus**. In **Pages**, open **Home**.

## Build a shared header

[Insert and customise the header](../videos/romy-header.mp4)

1. Choose **Insert a block**, search for **Header** and click the result. In **Layers**, click the chevron beside **Header** if it’s collapsed. You should see **Brand**, **Navigation** and **Button**. The navigation already shows Work and About.
2. Select the **Button** layer and press **Delete**. We’ll put the contact link on About instead.
3. Select **Brand**. In the inspector on the right, open **Content** and change the text from Forma to **Romy Park**. Leave **Destination** at `/` so the name links home.
4. In Layers, select **Header** itself. Under **Style**, choose **Share header site-wide**. Confirm that only one other page will change and choose **Share header**. Edits to this header will now appear on both pages.

## Write on the canvas

[Add a section, heading and introduction](../videos/romy-intro.mp4)

1. Select **Header** and click **Insert** in the left rail. Set **Block placement** to **After Header** and choose **Section**. Look in Layers. Header and Section should be at the same level. If the new section is inside Header, undo and check the placement. Only the header should be shared.
2. Keep the new empty **Section** selected. Click **Insert → Heading**. It sits one level inside Section. Under **Content → Heading level**, choose **H1**. This is the page’s main heading.
3. Double-click **New heading** on the canvas. Select the placeholder with **⌘ A** on Mac or **Ctrl + A** elsewhere. Type “I cut stories out of paper.” and press **Escape**.
4. In **Style**, set **Size** to **78**, **Line height** to **102%**, **Tracking** to **−3.3** and **Font weight** to **Extra bold**.
5. Select **Mobile** in the top bar. Change **Size** to **46** and **Tracking** to **−1.8**. Return to **Desktop**. The large type should be intact.
6. Select **Section** in Layers. Choose **Insert → Paragraph**. In **Content**, enter “I’m Romy, a Brighton illustrator making pictures for books, magazines and posters.” Under **Style**, change **Size** to **21**. The paragraph and heading should now sit together inside Section.

## Hang a pair of prints

[Lay out a responsive gallery](../videos/romy-gallery.mp4)

1. Select **Section** again, click **Insert**, search for **Gallery** and choose it. The three sample photos show how the layout works.
2. In **Content**, keep **Grid** and set **Columns** to **2** and **Mobile** to **1**. Leave **Gap** at **16** and **Fit** at **Cover**. Choose **3:2** for **Aspect ratio**, **0** for **Image radius** and **Expand image** for **Image click**. If your pictures have different shapes and you want to keep every edge, choose **Original ratio**.
3. Scroll down the inspector to **Image 3**. Click its **Remove image** bin. The gallery now has two places. Under **Image 1**, choose **Replace image** and pick the hare. Enter the alternative text and caption below. Repeat for **Image 2** with the tulips.

| Picture | Alternative text | Caption |
| --- | --- | --- |
| Hare | A blue hare leaps across an orange sun on a bright yellow background. | 01 / Daybreak |
| Tulips | A blackbird balances on a striped jug full of red tulips. | 02 / House guest |

Choose **Preview**, then **Mobile**. You should see the title and introduction above the two prints. The tulips follow the hare on a phone. The captions stay with their pictures.

## Put a picture beside the bio

[Arrange an image and a heading in columns](../videos/romy-about.mp4)

1. Go back to **Desktop** and choose **Exit preview**. Open **Pages → About**. The shared header should already be there.
2. In Layers, select the **Section** underneath Header. Check that it contains the starter title and paragraph, then press **Delete**. The header remains.
3. With Header selected, open **Insert**, set **Block placement** to **After Header** and add **Columns**. Expand both columns in Layers. Each contains a photo and a heading.
4. Delete the **Heading** inside **Column one**. Delete the **Image** inside **Column two**. You should be left with a picture on the left and text on the right.
5. Select the image. Under **Content**, click its preview to replace it with the swimmer. Keep its original proportions. For **Alternative text**, enter “A swimmer in a red suit glides past yellow and white stripes on a life ring.”
6. Select the heading in **Column two**. Change **Content** to “Hello, I’m Romy.” Choose **H1**, then open **Style**. Set **Size** to **52**, **Tracking** to **−2** and **Font weight** to **Extra bold**.

## Invite a commission

[Write the biography and link the email button](../videos/romy-contact.mp4)

1. Select **Column two**. Choose **Insert → Paragraph**. In **Content**, introduce the artist in her own words.

> I work from a bright little room in Brighton. Every picture starts with a pair of scissors and a pile of painted paper. Have a book, cover or poster in mind? Tell me about it.

2. Select **Column two** again and choose **Insert → Button**. Change **Content** to **Email Romy**. In **Destination**, type `mailto:romy@example.com`. Leave the arrow on. This is a sample address. For a real portfolio, replace it with an inbox you check.
3. Under **Style**, scroll to **Background** and use `#2144ca` for the fill. Select **Columns** in Layers, one level above the two individual columns. Choose **Align center** under **Layout** to centre the text beside the picture.
4. Preview on **Desktop** and **Mobile**. On a phone the picture sits above the greeting and the email button follows the invitation.

## Test and publish

[Check both pages and publish the portfolio](../videos/romy-live.mp4)

1. Switch to **Desktop**, exit the preview and open **Pages**. Click the settings icon beside **Home**. In **SEO**, set **Search title** to “Paper illustrations by Romy Park” and **SEO description** to “Two cut-paper illustrations by Romy Park. Meet a leaping blue hare and a blackbird among tulips.” Choose **Save**.
2. Open **Home**. Check **Preview → Tablet**. The prints should still sit side by side. Return to **Desktop** and exit the preview.
3. Choose **Publish**. Check that **2 entries** are ready. In [Site changes](../publishing/publishing.md#review-a-site-release), look for Home at `/` and About at `/about`. If you see one, check the publication status of About. Choose **Publish site**, then **View live site**. This serves the portfolio on your local Plinth installation. See [hosting](../operations/hosting.md) to put your own work online.
4. Click the hare and use **Next photo** to see the tulips. Press **Escape**. Follow **About** and check the destination of **Email Romy**. Clicking **Romy Park** or **Work** should bring you back to the two prints.

Try swapping the pictures using **Move image up** in the gallery. Check the titles and alternative text travelled with them. You can [preview changes](../publishing/publishing.md) before publishing a new version.

After your first release, [recover an unpublished heading](practice-site.md#recover-a-saved-draft) from a saved copy. For another exercise, try the [filmed publication review](practice-site.md#review-a-site-before-publishing) on a separate practice copy. You’ll spot a private page about to become public and fix its visibility before publishing.

## Practice a keyboard edit

[Practice a keyboard edit](../videos/romy-keyboard.mp4)

Try this on the practice site in Plinth v0.3.0 or later. Open **About** in the editor and start outside a text field. Use **⌘** and **Option** on Mac, **Ctrl** and **Alt** elsewhere.

1. Press **⌘/Ctrl + K**, type `bright little room` and press **Enter**. In **Layers**, find the selected **Paragraph** three levels deep under **Columns → Column two**.
2. Press **←** to focus **Column two**, then **←** again to collapse it. Press **→** twice to open it and reach **Heading**. Press **↓** and **Enter** to select the paragraph again.
3. Press **F2** (or **Fn + F2** on some Macs). The caret starts at the end of the biography. Type a space followed by “Ask about availability.” Press **Escape** to return to the paragraph in Layers.
4. Press **Option/Alt + ↑**. The paragraph moves above the greeting, into the first of three positions. Press **⌘/Ctrl + Z** once. **Heading**, **Paragraph** and **Button** should be back in order, with the new sentence still in place.
5. Press **⌘/Ctrl + S** and wait for **Saved**. Reload with **⌘/Ctrl + R**. Check that the new sentence still follows the greeting.
6. After reloading, focus starts on the page. Press **Tab** through the toolbar until **Publish** has focus, then press **Enter**. If Safari skips buttons, use **Option + Tab**.
7. Focus starts on **Close** in the dialog. Wait for the review and check that both pages are ready. For a longer list, **Tab** into **Site changes** and use the arrow keys to read it. The short example here fits without that extra stop. For a first publication, press **Tab** once to reach **Publish site**. If you’ve published before, as in the video, press **Tab** twice to pass **Publish page** and reach **Publish site**. Press **Enter**, check for **Site published** and read the updated biography on the live About page.

On a longer page, the [Layers shortcuts](../editor/builder-tools.md#navigate-layers-with-the-keyboard) let you move between sections without tabbing through every block.

## Nest a layer with the keyboard

[Nest a layer with the keyboard](../videos/romy-nesting.mp4)

On **About**, try moving the biography out of its column and back again. This exercise finishes with the original layout. Start outside a text field.

1. Press **⌘/Ctrl + K**, type `bright little room` and press **Enter**. Check that the **Paragraph** row has focus in **Column two**, between **Heading** and **Button**.
2. Press **Option/Alt + Shift + ←**. The paragraph moves up one level, immediately after **Column two**. Its row keeps the focus outline. The status reports “Moved out of Column two. Paragraph, 3 of 3.”
3. Press **⌘/Ctrl + Z** once. The paragraph returns to the second position in **Column two**, still selected and focused.
4. Press **Shift + F10**, use the arrow keys to reach **Move out of container** and press **Enter**. Check that the paragraph is back at the same level as **Column two**.
5. Press **Option/Alt + Shift + →** to move into the preceding container. The paragraph now follows **Button** inside **Column two**. Press **Option/Alt + ↑** once to return the paragraph to its original position. Wait for **Saved**.

## Estimate a commission

The extra chapters use [plugins included with Plinth](../developers/extensions.md#included-plugins) from v0.2.0 onwards. If you started with v0.1.1, [upgrade your practice project](../operations/hosting.md#updates) before continuing.

[Give Romy’s clients a guide price](../videos/romy-estimate.mp4)

Start with the finished portfolio. These are practice prices for a fictional studio. Use your own rates and terms on a real site.

1. On the dashboard, open **Plugins**. Choose **Activate** beside [Plinth Calculator](../plugins/calculator.md). Open **Pages → About**.
2. In **Layers**, select **Columns** so you have both the swimmer and the biography. Choose **Insert**, set **Block placement** to **After Columns** and add a **Section**. The new section should sit below both columns.
3. Keep the empty section selected. Choose **Insert**, search for **Calculator** and add **Plinth Calculator**. In **Content**, keep **Service quote** and **GBP**. Set **Heading** to “Illustration estimate”.
4. In **Services**, replace the first name with “Spot illustration” and set **Price per unit** to `180`. Expand the second row and enter “Book cover” and `480`. Change **Quantity label** to “Illustrations” and **Starting quantity** to `1`.
5. Under **Optional extras**, change the first name to “Extra sketch round” and **One-off price** to `45`. Leave **Selected by default** off. Expand **Follow-up call** and choose **Remove extra 2**. Leave the fixed fee and tax at zero.
6. In **Note below estimate**, enter “A guide price. Email Romy to confirm the brief and usage rights.” Set **Result background** to `#2144ca` to match **Email Romy**. Keep the result text white.
7. Open **Preview**. With **Spot illustration** selected, enter `2` under **Illustrations**. The total should be **£360**. Tick **Extra sketch round** to see **£405**. The extra applies once to the commission.
8. Choose **Mobile**. Check that the total sits below the choices. Return to **Desktop**, choose **Exit preview → Publish → Publish site** and follow **View live site**. About should open with one illustration at **£180**. The calculator sends no enquiry. The email button above it is still the way to reach Romy.

## Protect your sign-in

[Protect Romy’s dashboard with two-step sign-in](../videos/romy-security.mp4)

Use Plinth v0.2.0 or later and an authenticator app. The film uses a temporary training account. Passwords, the QR image, the setup key and all codes are hidden.

1. Open **People**. If this is your first visit, create the owner account with your own email and a unique password of at least 15 characters. Otherwise, sign in to your existing account. Choose **My profile**.
2. Under **Two-step sign-in**, select **Set up authenticator**. Confirm your current password and choose **Continue**.
3. In your authenticator app, add an account. Scan the QR code on your own screen or type the **Manual setup key** into the app. Keep both private.
4. Enter the **Six-digit code** from the app and choose **Turn on two-step sign-in**. Save the ten recovery codes somewhere secure, separate from your phone. You see this list once. Each code works once. Choose **Done**.
5. **Sign out**, then sign in with your email and password. Wait for a fresh code in the app, enter it and choose **Verify and sign in**. You should see the dashboard.
6. Open **Tools** and scroll to **Sign-in security**. The training site shows one protected administrator out of one. On a shared site, ask every administrator to do the same.

If sign-in is temporarily limited while you still have a session, stay signed in. From v0.6.0, **My profile** checks your password and code separately from public sign-in. Read [People and sign-in](../admin/accounts.md#two-step-sign-in) before replacing a device. The site operator should [back up the authenticator key](../operations/backup.md#authenticator-key) separately.
