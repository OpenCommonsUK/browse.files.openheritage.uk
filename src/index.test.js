import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./index.js";

// Answers like R2: in order, folders and files together, at most 1,000 at a time.
function bucket(keys) {
  return {
    async head(key) { return keys.includes(key) ? { key } : null; },
    async list({ prefix = "", delimiter, cursor = 0, limit = 1000 }) {
      const entries = [...new Set(keys.filter((key) => key.startsWith(prefix)).sort().map((key) => {
        const end = delimiter ? key.indexOf(delimiter, prefix.length) : -1;
        return end < 0 ? key : key.slice(0, end + 1);
      }))];
      const page = entries.slice(cursor, cursor + limit);
      const truncated = cursor + limit < entries.length;
      return {
        delimitedPrefixes: page.filter((key) => delimiter && key.endsWith(delimiter)),
        objects: page.filter((key) => !delimiter || !key.endsWith(delimiter))
          .map((key) => ({ key, size: 1234567, uploaded: new Date("2026-12-30T08:09:10Z") })),
        truncated,
        ...(truncated && { cursor: cursor + limit }),
      };
    },
  };
}

const get = (path, keys, init) =>
  worker.fetch(new Request(`https://browse.files.openheritage.uk${path}`, init), { BUILDS: bucket(keys) });

test("lists folders, files and the folder above", async () => {
  const keys = ["place/a/model/x.glb", "place/a/latest.json", "places.geojson"];
  const top = await (await get("/", keys)).text();
  assert.match(top, /<a href="place\/">place\/<\/a>/);
  assert.match(top, /<a href="https:\/\/files\.openheritage\.uk\/places\.geojson">places\.geojson<\/a><\/td><td>2026-12-30<span class="clock"> 08:09<\/span><\/td><td>1\.2 MB</);
  assert.doesNotMatch(top, /Parent folder/);

  const place = await (await get("/place/a/", keys)).text();
  assert.match(place, /<h1>Index of \/place\/a\/<\/h1>/);
  assert.match(place, /<a href="\.\.\/">/);
  assert.match(place, /<a href="model\/">/);
  assert.match(place, /files\.openheritage\.uk\/place\/a\/latest\.json"/);
});

test("lists every entry of a folder with thousands", async () => {
  const keys = [...Array(2500).keys()].flatMap((n) => [`big/f${n}/x`, `big/${n}.webp`]);
  const html = await (await get("/big/", keys)).text();
  assert.equal(html.match(/<tr class="(folder|file)">/g).length, 5000);
});

test("escapes names", async () => {
  const html = await (await get("/a%20%26/", [`a &/<img src=x>"'#?%.txt`, "a &/b:<c>/d"])).text();
  assert.doesNotMatch(html, /<img|<c>/);
  assert.match(html, /files\.openheritage\.uk\/a%20%26\/%3Cimg%20src%3Dx%3E%22'%23%3F%25\.txt"/);
  assert.match(html, /href="b%3A%3Cc%3E\/"/);
});

test("sends files to files.openheritage.uk and adds a folder's slash", async () => {
  const keys = ["place/a/x.glb"];
  const file = await get("/place/a/x.glb", keys);
  assert.equal(file.status, 302);
  assert.equal(file.headers.get("location"), "https://files.openheritage.uk/place/a/x.glb");
  assert.equal((await get("/place/a", keys)).headers.get("location"), "https://browse.files.openheritage.uk/place/a/");
});

test("answers 404 and 405", async () => {
  for (const path of ["/nope", "/nope/", "/%ff", "//evil.example/"]) assert.equal((await get(path, ["a/b"])).status, 404);
  assert.equal((await get("/", [], { method: "POST" })).status, 405);
});
