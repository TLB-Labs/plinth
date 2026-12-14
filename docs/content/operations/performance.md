# Measuring performance

Run the benchmark from the [CMS repository](../developers/codebase.md) after installing dependencies with `npm ci`. Start with the single starter post. Increase the count to exercise a larger publication.

```sh
npm run bench
npm run bench -- 1000
npm run bench -- 5000
```

The count accepts integers from 1 to 5,000. Each run creates a temporary site, starts the CMS on a random loopback port and removes the site on completion. It leaves your working database alone. The client runs in a separate process on the same machine. Run one benchmark at a time on an idle machine with enough memory and temporary disk space for the fixture.

## What runs

The fixture keeps the starter pages and copies the starter post with distinct titles, dates, categories and URLs. The benchmark times saving the full draft, reviewing and publishing it, loading and parsing the gzip editor response, then saving and publishing an excerpt change with a one-entry patch. The save timings start after the client has serialized each request. **Review** reports the whole-site comparison separately from the publication time. A single-entry release skips that comparison.

| Read workload | Requests |
| --- | --- |
| Home HTML | 200 warm-up requests, then 5,000 uncompressed home page reads |
| Mixed reads | 200 home pages, 200 posts sampled across the site, 100 archives, 200 home page ETag checks, 100 stylesheets, 100 scripts and 100 searches |
| Reads during publication | Ten readers request the edited post while a second one-entry publish adds a paragraph |

The mixed workload requests gzip for prepared HTML and Brotli for the versioned stylesheet and script. Searches return dynamically generated HTML. The 200 conditional responses must return HTTP 304 with the same ETag and an empty body. During publication, each read must carry the old or new post ETag. The final response must contain the new paragraph.

## Reading the results

- Compare runs with the same fixture size, code revision of the benchmark, Node version and machine. Repeat at least three times and compare the middle result for each metric. Older runs with the client and server sharing a process have a different baseline.
- The read rates use ten keep-alive connections. Latency includes receiving the entire body. The p95 is the time within which 95% of requests completed. Body sizes exclude headers. Reads started while the publish request is outstanding can finish after it returns. Check the maximum latency alongside the sample count, especially on small sites.
- Server memory is reported in MiB. RSS measures resident process memory. Peak RSS covers the whole run up to that line, including startup. Heap used and external memory help distinguish JavaScript allocations from native allocations such as buffers. These values overlap with RSS. Garbage collection runs normally, so a higher final snapshot alone cannot establish a leak.
- If publication slows as the post count grows, compare full and one-entry times, then check reader latency during publication. If mixed traffic slows while home HTML stays stable, inspect search cost, asset sizes and compression. Compare peak RSS against available memory with room for other services.

This local test excludes TLS, remote network latency, proxy caching, image resizing and browser rendering. The repeated starter content also compresses differently from a real editorial archive. Use the results to compare code changes under the same workload.

## Example with 5,000 posts

The table shows the median result for each metric across three consecutive local runs on an Apple M3 Pro with Node.js 26.13.0 on macOS. The fixture sent about 10.8 MiB of JSON for a full draft and about 2 KiB for one entry. These measurements from 12 December 2026 describe this test machine and fixture.

| Measurement | Result |
| --- | --- |
| Full draft save and full publish | 220 ms and 1,034 ms |
| Fetch and parse editor state | 118 ms |
| One-entry save and one-entry publish before the read test | 61 ms and 149 ms |
| Home HTML | 29,522 requests/s, 0.61 ms p95 |
| Mixed traffic including searches and conditional reads | 19,269 requests/s, 1.04 ms p95 |
| Reads started while publishing the paragraph | 70 requests per run, 5.42 ms median, 81.20 ms p95 |
| Peak server RSS | 714 MiB |

The publication sample is much smaller than the steady read samples. The server keeps serving the previous release while preparing the next one, but some work, including the final SQLite transaction, is synchronous. Expect higher latency during a publish. Repeat the test on your deployment hardware with representative pages before sizing a server.

## Workshop images

The two smaller cards on [Tide Table](../tutorials/tide-table.md#check-the-first-edition) each occupied 240 CSS pixels on desktop. At 1×, Chromium previously fetched all three 1,260-pixel originals. Choosing a 240-pixel file for each card and a 768-pixel file for the 709-pixel lead illustration cut image transfers by **84%** on this page.

These are single cold loads before and after the responsive image changes, recorded on 14 December 2026 in Chromium 151. Both sites used the published `with-plugins.json` layouts and supplied uploads. Tide Table used Forma on `/`. [Low Signal](../tutorials/low-signal.md#link-each-set-to-its-artist) used its compiled Tailwind theme on `/artists` with the consent banner open. Each load used a fresh browser context over unthrottled loopback with server variants already generated. Phone tests used 360 × 800 and desktop tests used 1440 × 900.

Each arrow runs from before to after. The width column shows the lead and one of the two matching card widths for Tide Table, and the width of each of the six prints for Low Signal. The journal mark changed from a 240-pixel variant to the 304-pixel original, which took fewer bytes to transfer (8,328 → 2,694). Image totals include the mark. Page totals include images.

| Page and screen | Selected widths (px) | Image bytes | Page bytes | CLS | LCP (ms) |
| --- | --- | --- | --- | --- | --- |
| Tide Table, phone 1× | 480 / 480 → 480 / 480 | 215,634 → 210,000 | 290,533 → 285,183 | 0 → 0 | 60 → 60 |
| Tide Table, phone 2× | 768 / 768 → 768 / 768 | 487,196 → 481,562 | 562,095 → 556,745 | 0 → 0 | 60 → 52 |
| Tide Table, desktop 1× | 1260 / 1260 → 768 / 240 | 1,218,678 → 197,012 | 1,293,577 → 272,195 | 0.002 → 0.002 | 108 → 72 |
| Tide Table, desktop 2× | 1260 / 1260 → 1260 / 480 | 1,218,678 → 532,530 | 1,293,577 → 607,713 | 0.002 → 0.002 | 72 → 64 |
| Low Signal, phone 1× | 480 → 480 | 265,012 → 265,012 | 336,707 → 337,261 | 0 → 0 | 48 → 36 |
| Low Signal, phone 2× | 768 → 768 | 580,712 → 580,712 | 652,407 → 652,961 | 0 → 0 | 48 → 36 |
| Low Signal, desktop 1× | 768 → 768 | 580,712 → 580,712 | 652,407 → 652,961 | 0 → 0 | 40 → 40 |
| Low Signal, desktop 2× | 768 → 768 | 580,712 → 580,712 | 652,407 → 652,961 | 0 → 0 | 48 → 44 |

The Low Signal prints occupied 634 pixels on desktop and 320 on phones. At desktop width the 480-pixel variant was too small, so the 768-pixel original remained the best available choice. The largest contentful paint (LCP) was the oystercatchers on Tide Table and the Neve Sen print on Low Signal. Cumulative layout shift (CLS) stayed the same to three decimal places. Local paint times vary between runs and cannot predict a visitor’s connection.

To repeat the check, use the live practice site so the browser can request [responsive sizes](../publishing/media.md#responsive-images). Set the viewport and pixel density before navigating. Start with an empty browser cache and wait for network activity to settle without scrolling. Inspect each image’s `currentSrc` and displayed width. Sum [transferSize](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/transferSize) for image requests, then for the navigation and all resources. Record LCP and CLS in the browser’s Performance panel.

## Regression check

```sh
node --test tests/performance/bench.test.ts
```

The test runs a 12-post fixture, verifies the workload and cleanup, and requires the mixed responses to stay below 6 MiB in total. They typically transfer about 2.5 MiB. If the limit trips, check for missing compression or unexpectedly large pages and assets before adjusting it. The test has no wall-clock or memory threshold.
