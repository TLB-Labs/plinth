# Measuring performance

Run the benchmark from the [CMS repository](../developers/codebase.md) after installing dependencies with `npm ci`. Start with the single starter post. Increase the count to exercise a larger publication.

```sh
npm run bench
npm run bench -- 1000
npm run bench -- 5000
```

The count accepts integers from 1 to 5,000. Each run creates a temporary site, starts the CMS on a random loopback port and removes the site on completion. It leaves your working database alone. The client runs in a separate process on the same machine. Run one benchmark at a time on an idle machine with enough memory and temporary disk space for the fixture.

## What runs

The fixture keeps the starter pages and copies the starter post with distinct titles, dates, categories and URLs. The benchmark times saving the full draft, publishing it, loading and parsing the gzip editor response, then saving and publishing an excerpt change with a one-entry patch. The save timings start after the client has serialized each request.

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

## Regression check

```sh
node --test tests/performance/bench.test.ts
```

The test runs a 12-post fixture, verifies the workload and cleanup, and requires the mixed responses to stay below 6 MiB in total. They typically transfer about 2.5 MiB. If the limit trips, check for missing compression or unexpectedly large pages and assets before adjusting it. The test has no wall-clock or memory threshold.
