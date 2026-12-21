# Set up a practice site

Use a fresh copy of Plinth to follow a complete build or open a finished project. You can keep a working site running in a separate folder while you practise.

## Choose a project

**New to the visual builder?** Start with [Romy Park](romy-park.md). Choose **Blank** and **Native CSS** in a fresh [Plinth installation](../start/quickstart.md). Open the builder and follow the portfolio guide from there. Its download contains just the artwork and licence. You’ll upload the pictures in Media and build both pages on screen.

| Project | What you will make | What you will learn |
| --- | --- | --- |
| [Romy Park](romy-park.md) | An illustrator’s portfolio | Build every section in the visual editor, arrange a gallery and link pages without code. Make an edit using only the keyboard. |
| [Morrow Bakehouse](morrow.md) | A bakery with a menu and a visitor guide | Style a two-column opening, work with photos and share a header and footer. |
| [Low Signal](low-signal.md) | A festival with a programme and six artist profiles | Compile a Tailwind theme, change utility classes and link times to performers. |
| [Tide Table](tide-table.md) | An illustrated journal with three stories | Create a reusable story design, feature the latest post and chart public fields with a project plugin. |

Each tutorial includes a working site preview, a download and short narrated chapters. If you downloaded the handbook ZIP, [serve the extracted handbook over HTTP](../start/quickstart.md#choose-the-matching-handbook) before opening **View site**. Plugin previews need a local server.

Watch full screen to see the inspector. In **Transcript**, choose a timestamp to replay a step. The captions are also visible when the sound is off. All chapters use Alice, a synthetic voice from ElevenLabs.

The rest of this guide covers the three projects that use prepared layouts. You can build along with the recordings or import a complete draft in a separate practice site.

## Create a project

Use Node.js 24 or newer with npm. Start in a folder where you keep projects. Run just **one** of these commands for the site you want to build. Use an empty project directory and leave npm’s optional dependencies enabled.

### Morrow Bakehouse

[Create a blank site](../videos/practice-create.mp4)

The recording uses the latest installer. Use the command in your edition of this handbook to follow that version, or [check a release download](../start/quickstart.md#check-a-release-download) before running it.

```sh
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz morrow --starter blank --css native --name "Morrow Bakehouse" --yes
cd morrow
```

### Low Signal

```sh
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz low-signal --starter blank --css tailwind --name "Low Signal" --yes
cd low-signal
```

### Tide Table

```sh
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz tide-table --starter blank --css native --name "Tide Table" --yes
cd tide-table
```

The installer downloads the matching CMS from GitHub. You should see `package.json`, `plugins` and `themes` in your project. The two native CSS projects need no theme build. See [Install Plinth](../start/quickstart.md) for interactive installation.

## Add the project files

1. Choose **Download project** at the top of your tutorial. Unzip the file separately. The ZIP contains the base project (`site.json`), a copy with the included plugins (`with-plugins.json`), the original `uploads` folder and a licence. The Low Signal kit also has a Tailwind source file.
2. If you started the editor to look around, press **Ctrl + C** in its terminal. In your new project, create a folder called `data` if necessary. Put the kit’s `uploads` folder inside it. If Plinth already made an empty `data/uploads` folder, copy the files into that folder. Keep their original names. For example, the bakery loaf should be at `data/uploads/morrow-loaf.webp`.
3. **For Low Signal only**, copy the supplied `themes/tailwind/theme.css` over the default stylesheet at that path in the new project. Run `npm run build:css` from the project folder. You should now have `themes/Tailwind.css`.

Plinth indexes the files at startup. Uploading them one by one in the dashboard gives them different URLs, so the supplied layouts would lose their pictures. Use these steps only with the practice files in a fresh project. Every upload has a public URL.

## Start the editor

Run `npm run dev` to use the default [editor on port 4090](http://127.0.0.1:4090/admin). If that port is in use, choose a free one. The recordings use the following command on macOS. On Windows PowerShell, set `$env:PORT = "4095"` and run `npm run dev`.

```sh
PORT=4095 npm run dev
```

Leave the terminal running. Open the editor address printed there. Most recordings use [4095](http://127.0.0.1:4095/admin) for Morrow, [4096](http://127.0.0.1:4096/admin) for Low Signal and [4097](http://127.0.0.1:4097/admin) for Tide Table. Some exercises use a temporary port. Always follow the address printed by your own server. Keep each project in its own folder with its own data. Open **Media** from the dashboard. Expect three images for the bakery, seven for the festival or five for the journal.

> Anyone who can reach this unconfigured editor can administer the site. Keep it local. [Create an owner](../start/quickstart.md#create-an-owner) before you share access or configure a public address.

## Build along with the videos

Leave Home blank and keep `site.json` aside. Open the tutorial in a second tab. **Copy layouts** takes you to the editable building blocks for this project. Expand an item, choose **Copy layout** and follow the instructions for the matching page. Copy the full array if your browser only selects the code. The [code editor](../editor/code-editor.md) replaces the current layout. Only paste into the new practice entry named in the lesson.

The videos use the supplied layouts to save time entering the repeated sections. You’ll edit the individual blocks on the canvas. Each project has its own sequence, so start at the first design step for [Morrow](morrow.md), [Low Signal](low-signal.md) or [Tide Table](tide-table.md).

## Review a site before publishing

The original workshop recordings show the earlier, shorter Publish panel. From v0.5.0, pause at **Publish** and check [Site changes](../publishing/publishing.md#review-a-site-release) before you confirm. Use the same check on all four projects.

[Review a site before publishing](../videos/review-publication.mp4)

Try the exercise on a disposable copy of the published [Romy Park portfolio](romy-park.md). Use harmless sample text throughout.

1. Open **Pages → New page** and name it **Studio notes**. Leave it out of the menu. In **Publishing**, choose **Ready for publication** and **Private**. Save, add a heading and paragraph and publish the site after checking that the new page has restricted access.
2. Make three draft changes. Change the Home heading to “Stories cut from paper.” In **Settings → General**, change **Tagline** to “Cut-paper illustrator in Brighton” and save. Edit the Studio notes paragraph, change its visibility to **Public** and save. Keep these changes in the draft.
3. In the builder, open **Studio notes → Publish**. This is where the recording starts. Look under **Becoming public now**. An unlinked page can still be visible in search or at its address. Find Home under **Updates to published entries** and **Settings** under **Shared changes**.
4. Choose **Publishing options → Publishing**. Set **Visibility** back to **Private** and save. Open **Publish** again. Check that Studio notes appears under **Restricted access**, that Home has changed and that the settings change is still included.
5. Choose **Publish site**. As a signed-out visitor, open `/studio-notes`. You should see **Page not found**. Return home to check the new heading.

## Give two Team pages different addresses

[Give two Team pages different addresses](../videos/practice-addresses.mp4)

Start in the builder on a [fresh blank site](../start/quickstart.md) running locally on v0.6.0 or later. Leave Home as it is. You only need page titles and parents for this exercise.

Each time you open **Pages → New page**, leave **URL slug** empty. After entering the title and choosing the parent, open **Publishing**, set **Status** to **Ready for publication**, keep **Visibility** set to **Public** and choose **Save**.

1. Create **About** and **Careers** separately. Leave **Parent page** set to **None** for both.
2. Create **Team** with **About · /about** as its parent. Check for `/about/team` below the field before you save. Create another **Team** with **Careers · /careers** as its parent. Expect `/careers/team`.
3. Create **Openings**. Choose **Team · /careers/team** as its parent and check for `/careers/team/openings`.
4. Open **Publish**. Review all six pages, including Home, and the shared changes. Check both Team addresses and Openings, then choose **Publish site**.
5. Open **Dashboard → Pages**. On the **Careers** row, choose **More actions → Move to Trash**. Read the warning. Both child pages would stay public with `careers` in their addresses. Choose **Cancel**.
6. Find the Team row with `/careers/team`. Choose **Quick edit**, change **Parent page** to **About · /about** and choose **Save**. The other Team already uses `/about/team`. Choose **Cancel** and check that both Team pages and Openings still have their original addresses.

To try a rename and check the redirect, follow [Create two Team pages](../publishing/publishing.md#create-two-team-pages) from step 4.

## Edit a heading by touch

[Edit a heading by touch](../videos/practice-touch.mp4)

This optional phone exercise starts with the published [Romy Park portfolio](romy-park.md) on Plinth v0.7.0 or later. The film uses a 390 × 844 px touch simulation. Your keyboard and text selection controls can look different.

1. Open **Home** in the builder. At this width it starts in **Mobile**. Tap **Desktop** to see the wider canvas, then return to **Mobile**.
2. Double-tap “I cut stories out of paper.” Select the full heading, type “Paper stories in colour.” and tap **Done**. Wait for **Saved**.
3. Reload the editor to check that the new heading is still there. Visit the public home page to check that the original heading is still live. Return to the builder without publishing.

You’ve completed step 1 of the [recovery exercise](#recover-a-saved-draft). Continue at step 2.

## Recover a saved draft

[Recover a saved draft](../videos/recover-draft.mp4)

Try this on a separate [Romy Park portfolio](romy-park.md) immediately after its first whole-site publication. Sign in as an administrator on v0.5.0 or later. Ask other editors to save and pause. A recovery copy contains the work saved on the server. Other tabs can still have unsaved changes.

1. On **Home**, double-click “I cut stories out of paper.” Select the whole heading, type “Paper stories in colour.” and press Escape. On a touch screen, double-tap to start writing and choose **Done** to finish. Wait for **Saved**. Leave the change unpublished.
2. Open **History → Published versions** and choose **Compare** beside **Version 1**. Keep **Current draft** on the right. Open **Home** to check both headings. Expect one overwritten entry with unpublished work and none removed.
3. Choose **Restore version 1** and confirm in your browser. The builder reloads. Note the recovery copy number and check that the original heading is back. The recording narrates the browser confirmations, which appear outside the captured page.
4. Open **History → Draft recovery copies**. Find the copy marked **Before a release restore** by its number and time. Open **Home** and check that “Paper stories in colour.” appears on the left. This time one entry will be overwritten, none will be removed and none has unpublished work.
5. Choose **Restore copy 1** and confirm. Your numbers may differ. After the reload, check the edited heading in the builder. Open the site root in a signed-out window. Visitors should still see “I cut stories out of paper.” Leave this practice change unpublished.

Each restore saves the draft it replaces. Learn how to [compare and recover copies](../publishing/revisions.md#recover-a-saved-draft) and [choose how many to keep](../operations/limits.md#storage-and-retention).

## Open the finished version

Use this route to inspect the result before you build or to compare your version in a separate practice project. **View site** opens the extended version in the handbook. The controls work locally. Morrow’s practice form never sends your answers.

For the original lessons or an installation of v0.1.1, use `site.json`. For the [Tide Table project plugin](tide-table.md#chart-a-public-field-with-a-project-plugin), start from `site.json` on Plinth v0.4.0 or later and download the [example code](../developers/plugin-api.md#install-the-chart) separately. To inspect the included plugin chapters, choose `with-plugins.json` in step 2. Use [Plinth v0.3.0 or later](../start/quickstart.md#choose-the-matching-handbook) for keyboard editing and storage review. The bakery inbox controls require v0.2.2 or later. The other included plugins require v0.2.0 or later. Use v0.7.0 or later for the touch exercises, the chart’s network and story checks, and the [workshop poll](../developers/plugin-api.md#build-a-workshop-poll). The poll uses a separate Studio Events download. Follow the [Low Signal variation](low-signal.md#ask-visitors-to-choose-a-workshop) to add it to the Tailwind site.

The practice file includes the built-in plugin blocks and their settings. It carries no inbox entries, account credentials or delivery configuration. Morrow uses local form protection and a fictional fallback address. Replace that address before using the form on a real site. You can follow its questions in the static preview without loading a provider. Romy Park remains an artwork-only download so you can follow every editing step by hand.

1. Install the project and add the files as described above. Use a fresh project for this copy. **Replace draft** overwrites its draft pages and settings. Check the entries marked for removal or replacement in the preview. From v0.5.0, note the recovery copy number after importing. If you recognise your own work there, cancel and start with a separate project.
2. In **Dashboard → Tools**, find the content import. Choose the extracted `site.json` and select **Replace entire draft**. Choose **Preview import**. Expect three entries for Morrow, four for Low Signal or five for Tide Table. Low Signal’s `with-plugins.json` adds a fifth entry for the policy page. Import switches consent and local counts off. Follow the [privacy lesson](low-signal.md#give-festival-visitors-a-choice) to try them. If you see skipped entries, check you chose the right mode. Review the [Plinth JSON rules](../operations/transfer.md#plinth-json), tick the confirmation box and choose **Replace draft**.
3. Return to the builder. Check the headings, navigation and images on Home. If pictures are missing, check the filenames, folder depth and that you restarted after copying.
4. Choose **Publish**. Review the imported pages, the theme and any shared templates. Check what will become public, then choose **Publish site**. Follow the live link and try each page. Publishing here only serves the site at your configured address. The handbook preview is an independent static copy.

Use **Ctrl + C** to stop the server. Restart from the same project folder to keep working. For a real site, read [hosting and storage](../operations/hosting.md) and [back up the database and media](../operations/backup.md). A project ZIP contains no account, password, publishing history or database.
