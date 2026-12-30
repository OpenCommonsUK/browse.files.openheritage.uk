# browse.files.openheritage.uk

A plain list of the files at files.openheritage.uk, like an old web server's. Put `browse.` in front of any folder's address to see what is in it: [browse.files.openheritage.uk/place/clumber-park/](https://browse.files.openheritage.uk/place/clumber-park/).

It is one Cloudflare Worker, [src/index.js](src/index.js), that lists the R2 bucket behind files.openheritage.uk. It never writes to the bucket, and files open from files.openheritage.uk. Pages are kept at the edge for an hour, so a new file can take that long to appear, or one more visit in a folder that is rarely opened. Search engines are asked not to list the pages.

`npm test` runs the tests, `npm run dev` runs it with an empty local bucket, and `npm run deploy` puts it live.

The code is [MIT](LICENSE). For the files, see [openheritage.uk/data](https://openheritage.uk/data).
