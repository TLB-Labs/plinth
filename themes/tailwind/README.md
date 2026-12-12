# Tailwind theme for Plinth

In a [generated site](https://tlb-labs.github.io/plinth/quickstart.html), select Tailwind during installation. Use `npm run dev` locally and `npm run build:css` before deployment.

In the CMS repository, run the following commands from the root. The first command installs the CMS dependencies. The second installs the optional theme compiler.

```sh
npm ci
npm --prefix themes/tailwind ci
npm --prefix themes/tailwind run build
npm run dev
```

Open [the editor](http://127.0.0.1:4090/admin). In **Themes**, apply **Tailwind**. Select a paragraph and paste `tw:rounded-2xl tw:bg-teal-50 tw:text-teal-900 tw:p-4 tw:@md:p-8` into **Settings → Additional CSS classes**. Compare Desktop with Mobile.

Edit [theme.css](theme.css). With the optional compiler installed, `npm run dev` watches this source and the project's `plugins/` folder, recompiles the CSS and restarts Plinth. An idle browser tab reloads automatically. After typing, wait for **Saved** and choose **Reload when ready**.

Commit the source and lockfile. Rebuild for deployment and include the generated `themes/Tailwind.css` with your site. The compiler and its dependencies stay on the build machine. See the [full guide](../../docs/content/developers/tailwind.md) for a typed plugin, class limits and troubleshooting.
