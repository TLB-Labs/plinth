# Build Low Signal with Tailwind

Turn a festival poster into a four-page site. Connect six set times to artist profiles, make a mobile menu and use Tailwind to give the whole festival a shared palette.

[Set up a practice site](practice-site.md) covers installation, artwork and importing a finished draft. Choose **Tailwind** for this project. The festival, venue, directions and email addresses are fictional.

## Prepare the theme and artwork

[Install Plinth and compile the festival theme](../videos/low-signal-start.mp4)

Start from a blank project to build each page. To explore the finished version, use the same theme and artwork steps first, then import `site.json` with **Replace draft** in the practice site. The import already includes all four pages and their shared sections. Skip the layout pastes and try [changing a set time](#change-a-set-time) or [extending the theme](#extend-the-theme).

1. Choose **Download project**. In a fresh working folder, unzip `low-signal.zip` into a folder called `files`. On macOS you can use the first command below. Skip it if you already extracted the kit. Check that Node.js is version 24 or newer.

```sh
unzip -q low-signal.zip -d files
node --version
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz low-signal --starter blank --css tailwind --name "Low Signal" --yes
cd low-signal
```

2. Inside `low-signal`, copy the seven prints before the first start. Check that `low-signal-knot.webp` sits beside the six artist prints. Keep the filenames intact.

```sh
mkdir -p data/uploads
cp ../files/uploads/*.webp data/uploads/
ls data/uploads
```

3. Replace the starter stylesheet with the one from the kit and compile it. Both folders should be side by side. You can also paste **Tailwind source** from the end of this guide into `themes/tailwind/theme.css` instead of copying the file.

```sh
cp ../files/themes/tailwind/theme.css themes/tailwind/theme.css
npm run build:css
ls -lh themes/Tailwind.css
PORT=4096 npm run dev
```

Open the [local builder](http://127.0.0.1:4096/admin). The blank canvas should be almost black. The installer selected **Tailwind** and the build wrote `themes/Tailwind.css`. Keep the terminal running while you work.

## Build Home from the layout

[Build the poster and adapt it to phones](../videos/low-signal-poster.mp4)

Use **Copy the layouts** in this guide. Each page layout is an array of editable Plinth blocks. The Home layout includes the header and footer. The other three layouts contain only the body of the page so you can share those two sections later.

1. In the guide, copy **Home**. In the builder, open the site name at the top left and choose **Code editor**. If you started with an empty Home, the **Block JSON** field contains `[]`.
2. Select the entire field and paste the Home layout. This replaces every block on the current page. Only do this on your new practice page. Keep `site.json` for the separate whole-site import.
3. Choose **Check blocks**. Look for **Blocks checked. No changes saved.** Choose **Apply changes** and wait for **Saved**. If you see a JSON error, copy the complete layout again, including the outer square brackets.
4. Open **Layers**. Look for **Header**, **Festival poster**, **Line-up**, **The event** and **Footer** in that order. Select **Festival poster** and open **Style → Layout**.

![Low Signal in the builder with Festival poster selected and two equal grid columns in the inspector](../images/low-signal-grid.jpg)

The [grid](../editor/grid.md) has two equal columns, **Align center** and a **Column gap** of `16`. The first column holds a stack named **Festival details**. The second contains a single **Image**. The title, venue and button stay editable because the image contains only the illustration.

### Set the type and spacing

1. Expand **Festival details** and select **Heading**. In **Content → Structure**, check **Heading level** is **H1**. Double-click the words on the canvas and press **⌘/Ctrl + A** to select the heading text. Type `LOW`, press **Shift + Enter**, type `SIGNAL` and press **Escape**. Both lines should stay in one heading.
2. Under **Style → Typography**, check **Size** is `119` and **Line height** is `85` percent on Desktop. Switch to **Tablet**, then **Mobile**. The sizes change to `70` and `82`. The phone title gets more space because the image now sits below it.
3. Still on Mobile, select **Festival poster**. It has one column and a gap of `26`. Switch back to **Desktop** and select **Image**. Check **Content → Image → Alternative text** reads “A striped chartreuse knot twists over a vermilion sun.”

### Style the programme button

[Change the button and line-up colours with Tailwind](../videos/low-signal-colour.mp4)

Select **Festival details → Button**. In **Content**, use `View programme` for the text and `/programme` for **Destination**. Leave **Show arrow** on. Under **Settings → Additional CSS classes**, find the following utilities.

```text
tw:bg-signal! tw:text-carbon! tw:hover:bg-flare! tw:transition-colors tw:px-5! tw:py-3! tw:@2xl:px-7! tw:@2xl:py-4!
```

![View programme selected in the poster with its Tailwind color, hover and padding classes visible in Settings](../images/low-signal-classes.jpg)

The theme defines `signal` as chartreuse, `carbon` as near-black and `flare` as vermilion. The final `!` gives these utilities priority over existing button styles. The `@2xl` classes increase the padding when the site canvas reaches 42 rem. Choose **Preview** and hover over the button to see the fill change. Press **Escape** to return.

Try a color change without rebuilding. Select **Line-up** and change `bill tw:bg-flare tw:text-carbon` to `bill tw:bg-signal tw:text-carbon` in **Additional CSS classes**. Click outside the field. The strip behind all six names should turn chartreuse. Choose **Undo** to restore the vermilion version.

## Make the other three pages

[Build Programme, Artists and Visit, then share the navigation](../videos/low-signal-pages.mp4)

For each row in the table, choose **Pages → New page**. Enter the **Title** and **URL slug**, leave **Parent page** at **None** and use the default layout. Under **Publishing**, choose **Ready for publication**, public visibility and no scheduled date. Add the description under **SEO → SEO description**, then choose **Save**.

| Title | URL slug | SEO description |
| --- | --- | --- |
| Programme | `programme` | See all six set times at Line Works, plus doors, the supper break and last entry. |
| Artists | `artists` | Listening notes for Neve Sen, Coil Choir, Order Form, Yara Quill, Ferrite and Kiln Index. |
| Visit | `visit` | Find Line Works, check door prices and plan a step-free visit to Low Signal in Sheffield. |

On each new page, copy the layout with the matching title. Use **Code editor** to replace the starter array, then **Check blocks → Apply changes**. The default layout may have copied Home’s header and footer. They disappear when you paste these body layouts. You’ll put them back together in the next step.

Open **Pages → Page settings for Home → SEO**. Set **SEO description** to “Six experimental music sets in a former cutlery works in Sheffield. Saturday 4 September 2027, 16:00–23:30.” Save and return to Home.

## Share the menu and footer

1. In **Layers**, expand **Header**. The **Low Signal** link goes to `/`. Select **Navigation** and open **Content → Menu**. Check **Navigation links** is **Local links** and **Collapse menu** is **Mobile**.
2. The three links inside Navigation lead to `/programme`, `/artists` and `/visit`. The **Tickets** button sits beside Navigation and links to `/visit#tickets`. Keeping it outside the menu makes it visible even when the menu is closed.
3. Select the top-level **Header** in Layers. Choose **Share header site-wide**, check the dialog lists three other layouts and choose **Share header**.
4. Select **Footer** and choose **Share footer site-wide → Share footer**. Open **Visit** to check both sections are there. Future edits to either [shared section](../design/patterns.md#share-headers-and-footers) update every linked copy in the draft.

## Link each set to its artist

[Connect artist profiles and edit a set time](../videos/low-signal-links.mp4)

On **Programme**, expand **Running order → Neve Sen**. Its three blocks give the time, artist link and instruments. On Desktop, the **Wide middle column** preset gives the name twice as much space as the time. On Mobile, the three blocks stack in reading order.

Select **Link** and find **Content → Link → Destination**. The path `/artists#neve-sen` sends the visitor to Artists, then to the section called `neve-sen`.

![Mobile Programme with the Neve Sen link selected and its destination set to /artists#neve-sen](../images/low-signal-programme.jpg)

Return to Desktop. Open **Artists → Layers → Artist index** and select the **Neve Sen** section around the entire profile. Its **Settings → Anchor ID** is `neve-sen`, without the `#`. The theme outlines that profile when a visitor follows the link.

![The whole Neve Sen profile selected with neve-sen in the Anchor ID field](../images/low-signal-anchor.jpg)

Use the same pairs on **Home → Line-up** and in the running order. Each artist needs one unique anchor on Artists.

Each print has a short description in **Content → Image → Alternative text**. Neve Sen’s reads “Bands of chartreuse and black ripple like water.” If you replace a print, update the description to match the new artwork.

| Set | Artist | Destination |
| --- | --- | --- |
| 16:30–17:05 | Neve Sen | `/artists#neve-sen` |
| 17:25–18:05 | Coil Choir | `/artists#coil-choir` |
| 18:25–19:05 | Order Form | `/artists#order-form` |
| 19:45–20:30 | Yara Quill | `/artists#yara-quill` |
| 20:55–21:45 | Ferrite | `/artists#ferrite` |
| 22:10–23:15 | Kiln Index | `/artists#kiln-index` |

On **Visit**, check the **Tickets** section has the anchor `tickets`. Expand **On the night → On the night details** and select a **Details** block. **Content → Disclosure → Summary** holds the question. The answer goes in **Content → Text**. Leave **Open by default** off so visitors can scan the questions.

## Change a set time

Suppose Coil Choir needs another five minutes to set up. Open **Programme → Running order → Coil Choir** and change the first paragraph to `17:30–18:05`. On **Artists → Artist index → Coil Choir**, change the time in the paragraph above the name to match. Leave the anchor alone. The name links should still land on the same profile.

These two paragraphs are independent. When updating a real timetable, compare both pages before publishing. For the original programme, put `17:25–18:05` back in both places.

## Extend the theme

[Add a utility and watch Tailwind rebuild](../videos/low-signal-theme.mp4)

Tailwind builds the classes listed in the source file. It cannot scan a class typed into the saved draft. Try adding an underline to the first artist link.

1. Wait for **Saved**. Open `themes/tailwind/theme.css` in your text editor and add this line beside the other `@source inline` lines.

```css
@source inline("tw:underline! tw:underline-offset-4");
```

2. Save the file. With `npm run dev` running, watch the terminal for the compiler to finish and Plinth to restart. Choose **Reload when ready** if the builder offers it.
3. In **Programme → Running order → Neve Sen → Link**, set **Settings → Additional CSS classes** to `tw:hover:text-signal! tw:underline! tw:underline-offset-4`. The artist name should now have an underline four pixels below the text.
4. Choose **Undo** to restore the link. Wait for **Saved**, remove the extra source line and save the stylesheet. See [using Tailwind in Plinth](../developers/tailwind.md) for other utilities and deployment.

## Check the visitor journey and publish

[Check the programme and publish the festival](../videos/low-signal-live.mp4)

1. On Home choose **Preview**. Compare Desktop, Tablet and Mobile. On Mobile, open **Menu** and follow **Programme**. Check that the first set is easy to find. The canvas opens linked pages at the top, so test the jumps to individual profiles on the published site.
2. Press **Escape** and wait for **Saved**. Choose **Publish**. Check the four titles and paths under **Becoming public now**. Read [Shared changes](../publishing/publishing.md#review-a-site-release) and check the Tailwind design in Preview before you choose **Publish site → View live site**. This releases the four pages together on your [local site](http://127.0.0.1:4096/).
3. From Programme, follow **Coil Choir**. Check the address ends in `/artists#coil-choir` and the outline frames the red and black print, name and set time. Return to the top and follow **Tickets**. Check the £18 and £10 prices, the step-free route and the quiet room details. Open **Where can I eat?** and compare the supper break with **Between sets** on Programme.

Before adapting this project for a real audience, replace the sample details and both `.example` email addresses. Build the theme with `npm run build:css` before deployment and include the generated `themes/Tailwind.css`. Follow the [hosting guide](../operations/hosting.md) when you’re ready to put the site online.

## Plan a festival route

The map, motion and privacy chapters use [plugins included with Plinth](../developers/extensions.md#included-plugins) from v0.2.0 onwards. If you started with v0.1.1, [upgrade your practice project](../operations/hosting.md#updates) before continuing.

[Plan a festival route](../videos/low-signal-map.mp4)

Start with the finished Low Signal draft and its compiled Tailwind theme. Use [Plinth Maps](../plugins/maps.md) to guide visitors from the yard gate to the main hall. This practice route uses the built-in garden illustration. For a real festival, choose an accurate venue plan and check the directions on site.

1. In **Plugins → Install plugin**, search for `Maps`. Choose **Plinth Maps → Activate in this draft**, then **Open builder**.
2. Open **Pages → Visit**. In **Layers**, select **Visit intro**. Choose **Insert**, set **Block placement** to **Inside Visit intro**, search for `Maps` and choose **Plinth Maps**.
3. Open **Content**. Set **Map heading** to `Around Line Works`. Keep **Plan image** empty. Expand each stop, replace **Place name** and **Directions or details** with the words below, then close that row.
4. For the first stop, click the path immediately below the gatehouse on the small plan. Aim for 16% from the left and 75% from the top. The other three pins keep their starting positions.

| Stop | Place name | Directions or details |
| --- | --- | --- |
| 1 | Yard gate | Look for the orange flag on File Cutters Yard. |
| 2 | Box office | Pay at the desk and collect your wristband. |
| 3 | Quiet room | Opposite the desk. Open all evening. |
| 4 | Main hall | All six sets take place here. The first starts at 16:30. |

5. In **Main hall**, type `Programme` in **Public page URL** and select the matching page. Set **Link text** to `Check set times`. Open **Lakeside café** and choose **Remove stop 5**. Check that the route now ends at the main hall.
6. Set **Pin colour** to `#0f0f0e`, **Pin text** to `#ceff1c` and **Route colour** to `#ff4c28`. These match the carbon, chartreuse and vermilion in the festival theme.
7. Choose **Preview**. Select pin 2, zoom in and choose **Reset view**. Select **Main hall** from the list and check pin 4 is highlighted. Switch to **Mobile** to check the numbered directions below the plan. Scroll the page through all four stops and tap **Main hall**. You should reach it without scrolling a separate list.
8. Return to **Desktop**, exit Preview and wait for **Saved**. Choose **Publish → Publish site → View live site**. On Visit, follow **Check set times** to Programme.

### Walk the route on a phone

[Walk the route on a phone](../videos/low-signal-stops.mp4)

Try the published **Visit** page on a phone. The film uses a 390 × 844 px touch simulation with the festival’s Tailwind theme. From the **Yard gate**, scroll down past **Box office** and **Quiet room**. All four directions should follow the page as you scroll. Tap **Main hall**, check that pin four lights up, then follow **Check set times** to **Programme**.

### Ask visitors to choose a workshop

[Vote for a festival workshop below the map](../videos/low-signal-poll.mp4)

This optional exercise starts with the published map and the compiled Low Signal theme. On Plinth v0.7.0 or later, [install and activate Studio Events](../developers/plugin-api.md#install-studio-events) in a separate practice copy. The poll is a project plugin and comes in its own download. Keep the existing Tailwind theme.

1. In **Posts → New post**, enter `Open studio` with the slug `open-studio`. In **Details → Custom fields**, add `venue` with the value `Line Works`. Under **Publishing**, keep the post public, choose **Ready for publication** and save.
2. In the builder, replace the placeholder paragraph with “Meet at the Line Works box office before the workshop.” Press Escape and wait for **Saved**.
3. Open **Pages → Visit**. In **Layers**, select **Plinth Maps** under **Visit intro**. Choose **Insert** and check **Block placement** says **After Plinth Maps**. Search for `Studio events` and add the block.
4. Check that **Open studio** shows **Line Works**. In **Content**, keep **Field recording** and **Screen printing** and turn on **Collect votes**. In **Preview**, vote for Screen printing. Check the message that no vote was saved.
5. Exit preview. Review Visit, Open studio and the shared changes, then publish the site. On the live **Visit** page, vote for Field recording. Check **Plugins → Studio events → Responses** for that choice.
6. Return to **Visit**. Select **Studio events** in **Layers**, open **Content** and turn off **Collect votes**. Publish again. The map and venue link remain after voting closes. For more tests, [try changing a workshop with an older tab open](../developers/plugin-api.md#change-and-close-the-poll).

## Make a moving sculpture

[Make a moving sculpture](../videos/low-signal-motion.mp4)

Give visitors a digital installation to explore during the supper break. Use [Plinth Motion](../plugins/motion.md) to echo the chartreuse knot on the festival poster. The built-in shape works without a model upload.

1. Open **Plugins → Install plugin**, search for `Motion`, select **Plinth Motion** and choose **Activate in this draft**.
2. Choose **Open builder → Pages → Programme**. Scroll down to **Between sets**. Select the paragraph beginning “The long break runs” and insert a **Paragraph** immediately after it.
3. In **Content**, enter `Loop Study · A moving sculpture for the supper break.` Keep the new paragraph selected. Choose **Insert**, search for **Plinth Motion** and insert it after the caption. **Plan your visit** should stay below the viewer.
4. Open **Content**. Leave **3D model (.glb)** and **Poster image** empty. Set **Built-in shape** to **Trefoil knot**, **Shape color** to `#ceff1c` and **Shape finish** to **Satin**.
5. For **Model description**, enter “A chartreuse knot with three loops turns against a charcoal backdrop.” Choose **Motion → Continuous turntable** and set **Seconds per turn** to `16`.
6. Under **Style → Block styles**, change **Backdrop** to `#0f0f0e` and **Viewer corners (px)** to `0`. Keep the desktop height at `460`. Switch to **Mobile** and set **Viewer height (px)** to `320`.
7. Open **Preview**. Watch the knot turn, then choose **Pause motion**. Focus the sculpture and press the right arrow to turn it by hand. Check the **Desktop** view too. If your device requests reduced motion, choose **Play motion** to start the turntable.
8. Exit Preview, wait for **Saved** and choose **Publish → Publish site → View live site**. Scroll down Programme to see *Loop Study* between the last set and the link to Visit.

## Give festival visitors a choice

[Give festival visitors a choice](../videos/low-signal-privacy.mp4)

Continue from [Make a moving sculpture](#make-a-moving-sculpture). Can someone allow analytics and decline session replay? Try both choices on the festival site. Keep the Google Tag Manager (GTM) container ID blank throughout this lesson. Cue Trace and its settings are fictional. No analytics or replay tag runs in this example.

[See the finished policy page](../previews/low-signal/privacy-policy.html) to compare your layout. This static sample shows the service details. The popup, test link and page counter belong to the running practice site. If you imported `with-plugins.json`, the fifth page and its settings are already there. Import switches consent and counts off. Review the example under **Settings → Privacy**, enable **Basic** with a blank container ID and skip to [checking the choices](#check-the-visitors-choices).

### Prepare the policy page

1. Open **Settings → Privacy**. Choose **Create a blank draft**. Plinth selects the new **Privacy policy** page and opens it in the builder with the festival header and footer.
2. In **Layers**, select **Paragraph** in the middle section. Open **Content** and enter “This festival demo keeps daily page totals for 30 days. No analytics or replay tags are installed.”
3. With the paragraph selected, choose **Insert**, search for **Cookie details** and add it below the paragraph. The placeholder will use your categories and services once you configure consent.
4. Open **Pages**. Choose the three dots beside **Privacy policy**, then **Publishing → Status → Ready for publication**. Keep the page public. Choose **Save** and wait for **Saved**.

### Describe an optional service

1. Use the Plinth logo to return to **Dashboard**, then choose **Settings → Privacy**. Under **Cookie consent**, set **Consent mode** to **Basic**. With a container configured, Basic waits for permission for an optional category before loading GTM. Leave **GTM container ID** empty here.
2. Set **Banner heading** to “Your choices at Low Signal”. For **Banner notice**, enter “Try the festival’s cookie settings. These examples run without any tracking tags.”
3. Keep **Necessary** and **Analytics**. Under **Category template**, leave **Custom category** selected and choose **Add category**. Enter **Session replay** as the name. Check that the suggested **Consent key** is `session_replay`. For **Category description**, enter “See how visitors move through the festival programme.”
4. Inside **Session replay**, choose **Add service**. Use the example below. The link is a placeholder.

| Field | Workshop value |
| --- | --- |
| Service name | Cue Trace (fictional) |
| Purpose, provider and data used | In this example, Cue Trace would replay taps and scrolling on the running order. |
| Cookies or other storage | `cue_demo` |
| Retention period | One day |
| Privacy URL | `https://cue-trace.example/privacy` |

Before using this on a real site, replace the practice text with your own policy and verify each service’s purpose, data, storage and retention. Listing a service describes it. You still need to configure every tag to respect the relevant permission. For example, a replay tag would check that `plinth_consent.session_replay` is `granted` on `plinth_consent_update`. Before connecting a container, [review who can publish tags](../admin/consent.md#connect-google-tag-manager). Keep that permission with someone trusted to administer the festival site.

### Check the visitor’s choices

1. Under **Page views**, tick **Count views of public pages**. Choose **Save changes**, then **Dashboard → Publish site**. Review the release and confirm **Publish site**.
2. Choose **View site**. On the festival banner, follow **Privacy policy**. Choose **Services and choices** and expand **Services · Cue Trace (fictional)**. Check the purpose, storage and retention against the values above.
3. Tick **Analytics** only. Leave **Session replay** clear and choose **Save choices**. Read the service details on the policy page. The block and the banner share the same information.
4. On the policy page, choose **Cookie settings**. Check that Analytics is still ticked. Choose **Reject all**, then open **Visit** from the festival menu. Reopen **Cookie settings** and check that both optional boxes are clear.
5. Return to **Settings → Privacy → Page views** and choose **Refresh counts**. Look for `/`, `/privacy-policy` and `/visit`. One visitor can account for all three views. These [local page counts](../admin/page-counts.md) run separately from optional tags and store daily totals by public path.

Try the published home page in a fresh browser profile at phone width. Press **Tab** to reveal **Skip to content**. Keep tabbing past the privacy link and choices without selecting one. The focus indicator should stay visible above the banner all the way to the email link in the footer.

## Copy the layouts

Expand a layout and copy its entire contents. Use each layout only on its matching new entry. Home includes the shared header and footer.
