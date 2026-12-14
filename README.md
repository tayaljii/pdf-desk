# PDF Desk

Everyday PDF tools that run entirely in your browser. Nothing is uploaded anywhere, so it's fine to use on marksheets, ID scans, contracts and anything else you wouldn't hand to a random "free PDF tools" website.

**Live:** https://tayaljii.github.io/pdf-desk/

## Tools

| Tool | What it's for |
| --- | --- |
| Merge PDFs | Join several PDFs into one, in any order |
| Extract pages | Pull out just the pages you need (`1-3, 7, 10-end`) |
| Delete pages | Drop blank or unwanted pages |
| Reorder pages | Put pages in a new order |
| Rotate pages | Fix sideways or upside-down scans |
| Split PDF | Cut a big PDF into files of N pages each |
| Add watermark | Stamp `DRAFT`, `CONFIDENTIAL` or a name diagonally across pages |
| Page numbers | `Page 3 of 12` in any corner, with an option to skip the cover |
| Images to PDF | Turn phone photos or scans (JPG/PNG) into a single PDF |
| Edit details | Change the title/author a PDF shows, or wipe them before sharing |

Page ranges accept things like `1-3, 7`, `10-end`, `5-1` (reversed) or `all`.

## How it works

It's a plain static site, no build step and no framework. The PDF work is done by [pdf-lib](https://pdf-lib.js.org), which edits the structure of the document directly in JavaScript. A copy of pdf-lib is kept in `vendor/` so the page doesn't depend on a CDN and works offline once loaded.

```
index.html      page
style.css
src/app.js      the UI
src/tools.js    the PDF operations (usable on their own, in the browser or Node)
vendor/         pdf-lib
```

What it can't do: compress PDFs, turn pages into images, or OCR. Those need the page to be drawn, which is a much heavier job than rearranging it.

## Run it locally

Any static server works. ES modules don't load from `file://`, so double-clicking `index.html` won't.

```bash
npx serve .
# or
python3 -m http.server
```

## Tests

```bash
npm install
npm test
```

To update pdf-lib, bump it in `package.json`, `npm install`, then `npm run vendor`.

## Host your own copy

Fork it, then in the repo go to **Settings → Pages**, choose **Deploy from a branch**, `main`, `/ (root)`. It'll be live at `https://<you>.github.io/pdf-desk/` in a minute or two.

## License

MIT. pdf-lib is MIT licensed too, see `vendor/pdf-lib.LICENSE.md`.
