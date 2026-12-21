# Install Plinth

Run a complete site on your computer. Start with an empty Home page or open Forma Studio, a sample site with four pages, one post and three photographs. Both start unpublished.

If a teammate has already set up Plinth, ask them for the site address and your sign-in link. Go straight to the [builder tour](tour.md).

## Choose the matching handbook

The **Development** handbook follows the `main` branch and can describe changes before they ship. A version number beside **Plinth Docs** identifies a release build. Choose a handbook that matches your installed version. Each [GitHub release](https://github.com/TLB-Labs/plinth/releases) includes its own `plinth-docs.zip`. Download the [v0.7.0 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.7.0/plinth-docs.zip), [v0.6.0 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.6.0/plinth-docs.zip), [v0.5.0 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.5.0/plinth-docs.zip), [v0.4.0 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.4.0/plinth-docs.zip), [v0.3.0 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.3.0/plinth-docs.zip), [v0.2.2 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.2.2/plinth-docs.zip), [v0.2.1 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.2.1/plinth-docs.zip), [v0.2.0 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.2.0/plinth-docs.zip) or the [v0.1.1 handbook](https://github.com/TLB-Labs/plinth/releases/download/v0.1.1/plinth-docs.zip) to match an existing installation.

Unzip the download and open `index.html` to read and search offline. The interactive workshop previews need HTTP to load their plugin modules. From the extracted folder containing `index.html`, run this command with Python 3, then open [the local handbook](http://127.0.0.1:4092/).

```sh
python3 -m http.server 4092 --bind 127.0.0.1
```

Keep the terminal open while you explore. Stop the server with **Ctrl + C**. For immediate jumps to video timestamps, use a server with HTTP byte ranges. Otherwise, wait for the video to load before seeking.

Version 0.7.0 opens the [editor at the matching screen size](../editor/responsive.md) and lets moderators [review comments across pages](../publishing/discussion.md#review-a-busy-queue). Developers can [build a workshop poll](../developers/plugin-api.md#build-a-workshop-poll) with the downloadable Studio Events plugin. Follow the [upgrade checklist](../operations/hosting.md#updates) for an existing site.

Version 0.6.0 adds [keyboard nesting](../tutorials/romy-park.md#nest-a-layer-with-the-keyboard), [form condition repair](../tutorials/morrow.md#repair-the-bakery-form), [address checks](../tutorials/practice-site.md#give-two-team-pages-different-addresses) and [live recovery](../operations/troubleshooting.md#retry-a-failed-live-release). Use the [upgrade checklist](../operations/hosting.md#updates) for an existing installation.

Version 0.5.0 adds [publication review](../tutorials/practice-site.md#review-a-site-before-publishing) and [saved draft recovery](../tutorials/practice-site.md#recover-a-saved-draft). Before upgrading, [back up each site](../operations/hosting.md#updates) and update REST clients that publish or restore a whole site.

Version 0.4.0 adds [Plugin API 1](../developers/plugin-api.md), a downloadable chart for native and Tailwind projects and a [theme CSS reference](../developers/theme-api.md). Review the [upgrade notes](../operations/hosting.md#updates) if you have project files or use the package API.

Version 0.3.0 adds [keyboard editing in Layers](../tutorials/romy-park.md#practice-a-keyboard-edit), [matching page names under different parents](../publishing/publishing.md#create-two-team-pages), [storage and retention](../operations/limits.md) and [responsive image improvements](../operations/performance.md#workshop-images). It retires the WordPress publishing routes and transfer tools. Review the [upgrade notes](../operations/hosting.md#updates) before switching.

Version 0.2.2 adds [database version checks](../operations/backup.md#upgrade-and-roll-back), [plugin recovery](../operations/troubleshooting.md#a-plugin-prevents-startup) and [Forms inbox warnings and export](../plugins/forms.md#review-and-remove-responses). Try the updated [Morrow workshop](../tutorials/morrow.md#take-bakery-enquiries).

Version 0.2.1 adds [trusted proxy support](../operations/hosting.md#visitor-addresses-behind-a-proxy) and [missing upload recovery](../operations/backup.md#repair-missing-originals). Version 0.2.0 includes the [five optional plugins](../developers/extensions.md#included-plugins), [two-step sign-in](../admin/accounts.md#two-step-sign-in), [search previews](../publishing/seo.md), [cookie consent](../admin/consent.md) and the extra [workshop chapters](../tutorials/practice-site.md). If you already have a site, follow the [upgrade guide](../operations/hosting.md#updates).

## Create a site

Use Node.js 24 or newer, npm and a modern browser. Open a terminal in the folder where you keep projects. The installer comes from the [TLB Labs GitHub release](https://github.com/TLB-Labs/plinth/releases/latest). It needs an internet connection and a new or empty project folder. To verify the installer before running it, [check a release download](#check-a-release-download) and use the local archive instead.

Workshop recordings show the latest installer available at filming. A numbered handbook pins its commands to that release. Use the written commands to follow the matching edition.

```sh
npx --yes https://github.com/TLB-Labs/plinth/releases/latest/download/create-plinth-cms.tgz my-site
cd my-site
npm run dev
```

Choose **blank** or **studio**, then **native** or **tailwind**. Press Enter twice for a blank site with native CSS. The installer creates the project and downloads the matching CMS version. Leave optional dependencies enabled for Sharp and esbuild. If you chose Tailwind, the installer also builds your stylesheet.

For a repeatable setup, choose a published tag from GitHub Releases and pass the choices after the project name. This example uses v0.7.0. Check that both installer and runtime downloads are available for your chosen tag first. The first `--yes` belongs to npx. The second accepts defaults for any remaining installer questions.

```sh
npx --yes https://github.com/TLB-Labs/plinth/releases/download/v0.7.0/create-plinth-cms.tgz studio --starter studio --css tailwind --name "Studio North" --yes
```

The `--name` option sets the site title. The studio sample’s **Brand** blocks still say Forma. Edit those separately on the canvas.

Use `--no-install` to inspect the generated files first. Then run `npm install` in the site directory. For Tailwind, `npm run dev` builds the missing stylesheet automatically. Run `npm run build:css` before using `npm start`. On future checkouts of a site with a lockfile, use `npm ci`. See [Develop a site](../developers/site-project.md) for the project structure and commands.

The server creates `data/plinth.sqlite` and `data/uploads/` on first start. Keep this folder private. Leave the terminal open.

## Check a release download

Download `SHA256SUMS` and the archive you want from the **same** [GitHub release](https://github.com/TLB-Labs/plinth/releases). In their folder, run this macOS or Linux command for the installer. It checks just one file.

```sh
grep -E '^[[:xdigit:]]{64}  create-plinth-cms\.tgz$' SHA256SUMS | shasum -a 256 -c -
```

Continue only if you see `create-plinth-cms.tgz: OK`. For the runtime or handbook, replace `create-plinth-cms\.tgz` with `plinth-cms\.tgz` or `plinth-docs\.zip` and check the matching filename. A match confirms that the bytes agree with the checksum. It cannot establish the publisher’s identity.

To use the checked installer, run `npx --yes ./create-plinth-cms.tgz my-site` instead of the URL command. It downloads the matching runtime and dependencies separately. Continue with `cd my-site` and `npm run dev`.

## Open your site

Go to [the visual builder](http://127.0.0.1:4090/admin). On a blank site, choose **Start with a heading** and type your first words. The studio sample opens with a cover image and a selected section. To see entries and settings, select the Plinth logo or open the [dashboard](http://127.0.0.1:4090/admin/dashboard).

![The empty Home page with actions to start a heading, insert a block or browse patterns](../images/blank.jpg)

> **Create an owner before sharing access.** Anyone who can reach the initial local editor can administer the site. Keep it on loopback and create your account before putting a proxy or tunnel in front of it.

## Create an owner

1. Open [People](http://127.0.0.1:4090/admin/people) on the same hostname.
2. Enter a name, email address and a unique password between 15 and 256 characters. Store the password in a password manager.
3. Create the owner account. Plinth signs you in. Verify that you can sign out and back in before inviting anyone else.

You can now [build a page](first-page.md) or [tour the builder](tour.md). Until the first site release, the home address opens the editor. Every upload has its own public URL, even if the page using it is private.

Enable [two-step sign-in](../admin/accounts.md#two-step-sign-in) for the owner and keep the [authenticator key](../operations/backup.md#authenticator-key) in a separate backup.

## Stop and restart

Press **Ctrl + C** in the server terminal. Start the site again with `npm start` from the same directory. Your working draft, past releases and account are kept in the data directory. Use one process per data directory.

If port 4090 is in use, choose another port before starting. For example, in a macOS or Linux shell, run the following command and open [the alternate address](http://127.0.0.1:4095/admin).

```sh
PORT=4095 npm start
```

## Move beyond local editing

Plan [backups](../operations/backup.md), review the [hosting instructions](../operations/hosting.md) and check [site health](../operations/health.md). Publishing inside Plinth makes the release available at its configured address. It does not arrange a domain or expose your computer to the internet.

## Work on Plinth itself

For the CMS source, full test suite and independent documentation project, use the [repository](https://github.com/TLB-Labs/plinth). A checkout starts with Forma Studio. You can use the same local commands for owner setup and publication.

```sh
git clone https://github.com/TLB-Labs/plinth.git
cd plinth
npm ci
npm run dev
```

See the [repository guide](../developers/codebase.md) for the core source layout.
