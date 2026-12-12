# Embeds

Choose **Embed** under Media or paste a single supported URL on the canvas or in an empty paragraph. In **Content**, choose a public entry from the URL field or paste a provider link. Set a meaningful player title, add an optional caption and choose an automatic, wide, square or portrait player. Automatic sizing uses a shorter player for individual audio tracks.

| Provider | Accepted links |
| --- | --- |
| [YouTube](https://support.google.com/youtube/answer/171780) | Watch, Shorts, live, youtu.be and embed links with an 11-character video ID |
| [Vimeo](https://github.com/vimeo/player.js) | Public numeric video links and player URLs |
| [TED](https://wordpress.org/documentation/article/ted-embed/) | Talk and player URLs with a single talk slug under `/talks/` |
| [VideoPress](https://jetpack.com/support/jetpack-videopress/jetpack-videopress-embed-your-videos/) | Links on videopress.com with an eight-character video ID under `/v/` or `/embed/` |
| [TikTok](https://developers.tiktok.com/docs/en/embed-player) | Full `/@creator/video/…` and `/player/v1/…` URLs with a 19-digit post ID. Automatic sizing uses portrait mode |
| [Dailymotion](https://developers.dailymotion.com/reference/migration-guide-new-embed-endpoint) | Copy the player URL from the iframe’s `src` attribute. It must include both IDs, as in `https://geo.dailymotion.com/player/x8lr5.html?video=x84qh53`. Ordinary video links lack the required Player ID |
| [Spotify](https://developer.spotify.com/documentation/embeds/tutorials/creating-an-embed) | Tracks, albums, playlists, artists, shows and episodes on open.spotify.com |
| [SoundCloud](https://developers.soundcloud.com/docs/api/html5-widget) | Public track and set links, or widget links containing a supported track or playlist URL |
| [Mixcloud](https://help.mixcloud.com/hc/en-us/articles/31904550121628-How-to-embed-content-on-other-sites) | Public show or track URLs with an ASCII profile and upload slug, including widget links with that feed |

External links require HTTPS. Plinth rebuilds the player URL from the recognized ID or public path and drops sharing tokens and playback options. It never fetches provider metadata, thumbnails or player scripts on the server. Unsupported addresses stay inactive. Private links, redirect services and provider-specific restrictions can prevent playback.

The editor and its preview remain inert. On the published site, the reader can activate the load button by mouse or keyboard. This connects their browser to the named provider, which may receive their IP address and site origin and use cookies or local storage. YouTube uses its privacy-enhanced domain. Players require JavaScript and autoplay is disabled.

Local cards use the public entry's title, excerpt, optional featured image and permalink. The builder stores a reference to the selected entry so the card follows URL changes. A target that is private, password protected, scheduled for the future, pending, in draft or in Trash produces no public card.

[WordPress transfers](../wordpress/transfer.md) recognize supported standalone URLs, embed figures, classic embed shortcodes and player iframe sources. Imported frames lose custom attributes and scripts. The importer can link an embedded source URL to an entry matched in the same migration. Exports write public URLs and captions into WordPress embed figures. Review player titles and aspect ratios after moving sites.
