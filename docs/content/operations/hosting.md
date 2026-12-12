# Hosting and storage

## Local setup

Plinth binds to `127.0.0.1`. Start one server per data directory. The default editor is [http://127.0.0.1:4090/admin](http://127.0.0.1:4090/admin). Choose one hostname and use it consistently for sign-in and editing.

| Environment variable | Effect |
| --- | --- |
| `PORT` | Local HTTP port, default 4090 |
| `PLINTH_DATA` | Site directory, default `data/` beside `server.ts` |
| `PLINTH_PASSWORD` | Optional initial HTTP Basic password for the username `admin`. The first owner account supersedes this credential. |
| `PLINTH_ORIGIN` | Exact public HTTPS origin for the primary site behind a local reverse proxy. Requires an existing owner. |
| `PLINTH_PINGBACK_ORIGINS` | Optional comma-separated list of approved HTTPS peers on the primary site. [Pingbacks](../publishing/discussion.md#pingbacks-between-approved-blogs) also require publication of the relevant Discussion options. |
| `PLINTH_TRACKBACK_ORIGINS` | Optional comma-separated list of HTTPS recipients for [manual Trackbacks](../publishing/discussion.md#send-a-trackback) by administrators on the primary site. Leave unset to disable sending. |
| `PLINTH_NETWORK_ORIGINS` | Optional list of approved child sites such as `studio=https://atelier.example,press=https://press.example`. Requires `PLINTH_ORIGIN`. See [site network](../admin/network.md). |
| `PLINTH_SAFE_MODE=1` | Start without executing operator plugin modules. See [plugin recovery](../developers/extensions.md). |
| `PLINTH_SENDMAIL_PATH` and `PLINTH_MAIL_FROM` | Optional hosted-site [transactional email](../admin/mail.md) through a local program. |

Keep the data directory outside any static file server. It contains `plinth.sqlite`, SQLite write-ahead log files and `uploads/`. The [site network](../admin/network.md) stores additional sites under `sites/`. Each site needs its own [backup](backup.md). Use an absolute path for `PLINTH_DATA` in a service.

## An HTTPS origin

1. Start locally with no `PLINTH_ORIGIN`. Create the primary owner in **People**. Verify sign-out and sign-in. Keep a tested backup and a way to run the [local recovery command](../admin/accounts.md).
2. In **Settings → General**, leave **Public URL** empty to use the server origin or set the exact final public origin. Publish the site. Stop the local server before starting another process on the same data.
3. Configure an HTTPS reverse proxy on the same machine to forward requests to the local port. Forward the original Host, path, query and Origin headers. Limit accepted public hosts to the configured name. Send upload requests, byte ranges and conditional headers through unchanged. Match proxy body limits to the [media limits](../publishing/media.md) you want to support.
4. Start Plinth with a bare HTTPS origin. Substitute a hostname and data directory you control.

```sh
PLINTH_DATA=/srv/plinth/studio PLINTH_ORIGIN=https://studio.example PORT=4090 npm start
```

The server checks the exact Host, including a nonstandard port. It uses the configured origin when checking editor requests, creating sign-in cookies and building links. Origin values with paths or a trailing slash are rejected. Requests to the listener's local hostname are also rejected in this mode. Hosted networks are off by default. To enable one, [configure distinct HTTPS origins](../admin/network.md#host-an-https-network) and proxy each approved hostname to the same listener. Keep caches separate by host.

Do not cache the editor, API, sign-in, private pages or password responses at the proxy. Retain Cache-Control, Vary and Set-Cookie headers. Plinth does not terminate TLS, configure DNS, provision certificates or manage the server process. Review access controls, resource limits, backups and the installed extensions before exposing a site. The included HTTP tests simulate the proxy boundary. They do not validate an external hosting environment.

## Updates

Stop the process before replacing code or installing dependencies. Take a backup and keep the prior application files together. Use `npm ci` with the matching lock file and restart. Startup discovers trusted disk extensions, applies local SQLite initialisation and rebuilds the published cache. Recheck owner sign-in, public pages, media and **Tools → Site health**. Test restoration in a new directory before relying on a backup.
