const FILES = "https://files.openheritage.uk/";

const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const address = (key) => key.split("/").map(encodeURIComponent).join("/");

function size(bytes) {
  if (bytes < 1000) return `${bytes} B`;
  let unit = -1;
  do { bytes /= 1000; unit++; } while (bytes >= 999.5 && unit < 3);
  return `${bytes < 9.95 ? bytes.toFixed(1) : Math.round(bytes)} ${["kB", "MB", "GB", "TB"][unit]}`;
}

// R2 gives at most 1,000 entries at a time.
async function list(bucket, prefix) {
  const folders = [], files = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, delimiter: "/", cursor });
    folders.push(...page.delimitedPrefixes);
    files.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { folders, files };
}

function answer(title, body, status = 200) {
  const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="icon" href="data:,">
<style>
:root { color-scheme: light dark; --line: light-dark(#e3e3e3, #333); --quiet: light-dark(#5f5f5f, #a5a5a5); --link: light-dark(#0b57c2, #8ab8ff) }
body { max-width: 60rem; margin: 0 auto; padding: 2rem 1rem; font: 1rem/1.5 system-ui, sans-serif; background: light-dark(#fff, #161616); color: light-dark(#1a1a1a, #eee) }
h1 { margin: 0 0 1.5rem; font-size: 1.5rem; line-height: 1.25; overflow-wrap: anywhere }
a { color: var(--link); text-decoration: none }
a:hover { text-decoration: underline }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums }
th, td { padding: .5rem; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top }
th { font-size: .875rem }
th, td + td, footer { color: var(--quiet) }
td:first-child { overflow-wrap: anywhere }
td:nth-child(2) { white-space: nowrap }
th:last-child, td:last-child { text-align: right; white-space: nowrap }
tbody tr:hover { background: light-dark(#f5f7fa, #212121) }
td a::before { content: ""; display: inline-block; width: 1.125rem; height: 1.125rem; margin-right: .625rem; vertical-align: -.1875rem; background: currentColor; mask: var(--icon) center / contain no-repeat }
.folder a { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M1 3h5l2 2h7v9H1z'/%3E%3C/svg%3E") }
.file a { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 1.5h6l3 3v10h-9z' fill='none' stroke='%23000' stroke-width='1.5'/%3E%3C/svg%3E") }
.up a { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M8 14V3M3 8l5-5 5 5' fill='none' stroke='%23000' stroke-width='2'/%3E%3C/svg%3E") }
footer { margin-top: 1.5rem; font-size: .875rem }
@media (max-width: 40rem) { .clock { display: none } }
</style>
</head>
<body>
<h1>${title}</h1>
${body}
<footer>Files from <a href="https://openheritage.uk/">OpenHeritage</a>. <a href="https://openheritage.uk/data">About the data</a></footer>
</body>
</html>
`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Browsers keep a page for five minutes. The edge keeps it for an hour, then refreshes it behind the next visitor.
      "cache-control": `public, max-age=${status === 200 ? 300 : 60}`,
      ...(status === 200 && { "cloudflare-cdn-cache-control": "public, max-age=3600, stale-while-revalidate=86400" }),
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    },
  });
}

const missing = () => answer("Not found", `<p>There is no such file or folder. <a href="/">All files</a></p>`, 404);

function redirect(location) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "public, max-age=300" } });
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed\n", { status: 405, headers: { allow: "GET, HEAD" } });
    }

    const url = new URL(request.url);
    let path;
    try {
      path = decodeURIComponent(url.pathname.slice(1));
    } catch {
      return missing();
    }

    // Without a slash at the end it is a file, or a folder typed without its slash.
    if (path && !path.endsWith("/")) {
      if (await env.BUILDS.head(path)) return redirect(FILES + address(path));
      const inside = await env.BUILDS.list({ prefix: `${path}/`, limit: 1 });
      return inside.objects.length ? redirect(`${url.origin}/${address(path)}/`) : missing();
    }

    const { folders, files } = await list(env.BUILDS, path);
    if (path && !folders.length && !files.length) return missing();

    const rows = [
      ...(path ? [`<tr class="up"><td><a href="../">Parent folder</a></td><td></td><td></td></tr>`] : []),
      ...folders.map((key) => {
        const name = key.slice(path.length);
        return `<tr class="folder"><td><a href="${address(name)}">${escape(name)}</a></td><td></td><td></td></tr>`;
      }),
      ...files.map((file) => {
        const name = file.key.slice(path.length);
        const [day, clock] = file.uploaded.toISOString().slice(0, 16).split("T");
        return `<tr class="file"><td><a href="${FILES}${address(file.key)}">${escape(name)}</a></td><td>${day}<span class="clock"> ${clock}</span></td><td>${size(file.size)}</td></tr>`;
      }),
    ];
    return answer(`Index of /${escape(path)}`, `<table>
<thead><tr><th>Name</th><th>Date</th><th>Size</th></tr></thead>
<tbody>
${rows.join("\n")}
</tbody>
</table>`);
  },
};
