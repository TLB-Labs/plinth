# Install Plinth

Run a complete site on your computer. The starter project is an architecture studio with four pages, a journal post and three sample photographs. You can edit the entire site before anyone sees a public page.

If a teammate has already set up Plinth, ask them for the site address and your sign-in link. Go straight to the [builder tour](tour.md).

## What you need

- A copy of the Plinth project with `package.json` and `package-lock.json`.
- Node.js 24 or newer, npm and a modern browser.
- A writable directory for the database and uploaded files.

Open a terminal in the project directory. Check your versions, then install the dependencies. Plinth runs TypeScript directly in Node.js and serves compiled JavaScript to the browser. Leave optional dependencies enabled so the correct image and bundling tools can load on your machine.

```sh
node --version
npm --version
npm ci
npm start
```

The server creates `data/plinth.sqlite` and `data/uploads/` the first time it starts. It builds the editor scripts at startup. Leave the terminal open.

## Open your site

Go to [the visual builder](http://127.0.0.1:4090/admin). The starter page opens with the hero section selected. To see your entries and settings, select the Plinth logo or open the [dashboard](http://127.0.0.1:4090/admin/dashboard).

![The Plinth editor showing the starter home page with the hero selected](../images/editor.jpg)

> **Create an owner before sharing access.** Anyone who can reach the initial local editor can administer the site. Keep it on loopback and create your account before putting a proxy or tunnel in front of it.

## Create an owner

1. Open [People](http://127.0.0.1:4090/admin/people) on the same hostname.
2. Enter a name, email address and a unique password between 15 and 256 characters. Store the password in a password manager.
3. Create the owner account. Plinth signs you in. Verify that you can sign out and back in before inviting anyone else.

You can now [build a page](first-page.md) or [tour the builder](tour.md). Until the first site release, the home address opens the editor. Every upload has its own public URL, even if the page using it is private.

## Stop and restart

Press **Ctrl + C** in the server terminal. Start the site again with `npm start` from the same directory. Your working draft, past releases and account are kept in the data directory. Use one process per data directory.

If port 4090 is in use, choose another port before starting. For example, in a macOS or Linux shell, run the following command and open [the alternate address](http://127.0.0.1:4095/admin).

```sh
PORT=4095 npm start
```

## Move beyond local editing

Plan [backups](../operations/backup.md), review the [hosting instructions](../operations/hosting.md) and check [site health](../operations/health.md). Publishing inside Plinth makes the release available at its configured address. It does not arrange a domain or expose your computer to the internet.
