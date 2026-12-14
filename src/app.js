import * as pdf from "./tools.js";

const $ = (id) => document.getElementById(id);

const range = (label = "Pages", value = "", hint = "e.g. 1-3, 7, 10-end") => ({ name: "range", label, value, hint });

const TOOLS = {
  merge: {
    title: "Merge PDFs",
    blurb: "Join several PDFs into one, in the order listed. Use the arrows to reorder.",
    multiple: true,
    run: async (files) => [{ name: "merged.pdf", bytes: await pdf.merge(files.map((f) => f.bytes)) }],
  },
  extract: {
    title: "Extract pages",
    blurb: "Make a new PDF from just the pages you want, in the order you type them.",
    fields: [range("Pages to keep")],
    run: async ([f], v) => [{ name: suffix(f.name, "pages"), bytes: await pdf.extractPages(f.bytes, v.range) }],
  },
  remove: {
    title: "Delete pages",
    blurb: "Take pages out of a PDF.",
    fields: [range("Pages to delete")],
    run: async ([f], v) => [{ name: suffix(f.name, "trimmed"), bytes: await pdf.removePages(f.bytes, v.range) }],
  },
  reorder: {
    title: "Reorder pages",
    blurb: "Type the new order. Pages you leave out follow at the end, in their usual order.",
    fields: [range("New order", "", "e.g. 3, 1, 2")],
    run: async ([f], v) => [{ name: suffix(f.name, "reordered"), bytes: await pdf.reorderPages(f.bytes, v.range) }],
  },
  rotate: {
    title: "Rotate pages",
    blurb: "Fix scanned pages that came out sideways or upside down.",
    fields: [
      range("Pages", "all"),
      { name: "angle", label: "Rotate", type: "select", value: "90", options: [["90", "90° clockwise"], ["180", "180°"], ["270", "90° anticlockwise"]] },
    ],
    run: async ([f], v) => [{ name: suffix(f.name, "rotated"), bytes: await pdf.rotatePages(f.bytes, v.range, Number(v.angle)) }],
  },
  split: {
    title: "Split PDF",
    blurb: "Cut a PDF into smaller files with a fixed number of pages each.",
    fields: [{ name: "every", label: "Pages per file", type: "number", value: 1, min: 1 }],
    run: async ([f], v) =>
      (await pdf.splitEvery(f.bytes, v.every)).map((p) => ({
        name: suffix(f.name, p.from === p.to ? `p${p.from}` : `p${p.from}-${p.to}`),
        bytes: p.bytes,
      })),
  },
  watermark: {
    title: "Add watermark",
    blurb: "Stamp text diagonally across the pages, like DRAFT or a name.",
    fields: [
      { name: "text", label: "Text", value: "CONFIDENTIAL" },
      { name: "opacity", label: "Opacity", type: "number", value: 0.15, min: 0.05, max: 1, step: 0.05 },
      { name: "color", label: "Colour", type: "color", value: "#888888" },
      range("Pages", "all"),
    ],
    run: async ([f], v) => [
      { name: suffix(f.name, "watermarked"), bytes: await pdf.watermark(f.bytes, { ...v, opacity: Number(v.opacity) }) },
    ],
  },
  numbers: {
    title: "Page numbers",
    blurb: "Number the pages. {n} is the page number and {total} the page count.",
    fields: [
      { name: "format", label: "Format", value: "Page {n} of {total}" },
      {
        name: "position",
        label: "Position",
        type: "select",
        value: "bottom-center",
        options: ["bottom-center", "bottom-right", "bottom-left", "top-center", "top-right", "top-left"].map((p) => [p, p.replace("-", " ")]),
      },
      { name: "start", label: "Start at", type: "number", value: 1, min: 0 },
      { name: "skipFirst", label: "Skip the cover page", type: "checkbox", value: false },
    ],
    run: async ([f], v) => [{ name: suffix(f.name, "numbered"), bytes: await pdf.addPageNumbers(f.bytes, v) }],
  },
  images: {
    title: "Images to PDF",
    blurb: "Turn photos or scans (JPG, PNG) into one PDF, one image per page.",
    multiple: true,
    accept: "image/jpeg,image/png",
    fields: [
      { name: "pageSize", label: "Page size", type: "select", value: "a4", options: [["a4", "A4"], ["letter", "Letter"], ["fit", "Same as image"]] },
      { name: "margin", label: "Margin (pt)", type: "number", value: 24, min: 0 },
    ],
    run: async (files, v) => [
      { name: "images.pdf", bytes: await pdf.imagesToPdf(files.map((f) => ({ bytes: f.bytes, type: f.type })), { ...v, margin: Number(v.margin) }) },
    ],
  },
  metadata: {
    title: "Edit details",
    blurb: "Change the title and author a PDF shows, or wipe them before sharing.",
    fields: [
      { name: "title", label: "Title", value: "" },
      { name: "author", label: "Author", value: "" },
      { name: "subject", label: "Subject", value: "" },
      { name: "keywords", label: "Keywords", value: "", hint: "comma separated" },
      { name: "clear", label: "Remove all details instead", type: "checkbox", value: false },
    ],
    fill: (meta) => meta,
    run: async ([f], v) => [{ name: f.name, bytes: await pdf.setMetadata(f.bytes, v) }],
  },
};

let current = "merge";
let files = [];
let urls = [];

function suffix(name, tag) {
  return name.replace(/\.pdf$/i, "") + `-${tag}.pdf`;
}

function setStatus(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}

function clearResults() {
  urls.forEach(URL.revokeObjectURL);
  urls = [];
  $("results").replaceChildren();
}

function renderNav() {
  $("tools").replaceChildren(
    ...Object.entries(TOOLS).map(([key, tool]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = tool.title;
      b.setAttribute("aria-current", key === current);
      b.onclick = () => selectTool(key);
      return b;
    })
  );
}

function renderFields(values = {}) {
  const tool = TOOLS[current];
  $("options").replaceChildren(
    ...(tool.fields ?? []).map((f) => {
      const wrap = document.createElement("label");
      wrap.className = f.type === "checkbox" ? "field check" : "field";

      let input;
      if (f.type === "select") {
        input = document.createElement("select");
        for (const [value, label] of f.options) input.add(new Option(label, value));
      } else {
        input = document.createElement("input");
        input.type = f.type ?? "text";
        for (const k of ["min", "max", "step"]) if (f[k] != null) input[k] = f[k];
      }
      input.name = f.name;
      const value = values[f.name] ?? f.value;
      if (f.type === "checkbox") input.checked = value;
      else input.value = value;

      const text = document.createElement("span");
      text.textContent = f.label;
      if (f.type === "checkbox") wrap.append(input, text);
      else wrap.append(text, input);

      if (f.hint) {
        const hint = document.createElement("small");
        hint.textContent = f.hint;
        wrap.append(hint);
      }
      return wrap;
    })
  );
}

function readFields() {
  const values = {};
  for (const el of $("options").elements) {
    values[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return values;
}

function renderFiles() {
  const tool = TOOLS[current];
  $("files").replaceChildren(
    ...files.map((f, i) => {
      const li = document.createElement("li");
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = f.name;
      const meta = document.createElement("span");
      meta.className = "meta";
      meta.textContent = [f.pages && `${f.pages} page${f.pages > 1 ? "s" : ""}`, size(f.bytes.length)].filter(Boolean).join(" · ");
      li.append(name, meta);

      const btn = (label, title, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.title = title;
        b.onclick = fn;
        li.append(b);
      };
      if (tool.multiple) {
        btn("↑", "Move up", () => move(i, -1));
        btn("↓", "Move down", () => move(i, 1));
      }
      btn("✕", "Remove", () => {
        files.splice(i, 1);
        update();
      });
      return li;
    })
  );
}

function move(i, by) {
  const j = i + by;
  if (j < 0 || j >= files.length) return;
  [files[i], files[j]] = [files[j], files[i]];
  update();
}

function size(n) {
  return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
}

function update() {
  const tool = TOOLS[current];
  renderFiles();
  $("run").disabled = files.length < (current === "merge" ? 2 : 1);
  $("drop-label").textContent = tool.multiple ? (files.length ? "Add more files" : "Choose files") : files.length ? "Choose a different file" : "Choose a file";
}

function selectTool(key) {
  const wasImages = current === "images";
  current = key;
  const tool = TOOLS[key];
  if (!tool.multiple) files = files.slice(0, 1);
  if (wasImages !== (key === "images")) files = [];

  $("tool-title").textContent = tool.title;
  $("tool-blurb").textContent = tool.blurb;
  const input = $("file-input");
  input.multiple = !!tool.multiple;
  input.accept = tool.accept ?? "application/pdf";

  clearResults();
  setStatus("");
  renderNav();
  renderFields(tool.fill && files[0]?.meta ? tool.fill(files[0].meta) : {});
  update();
  history.replaceState(null, "", `#${key}`);
}

async function addFiles(list) {
  const tool = TOOLS[current];
  const wanted = [...list].filter((f) => (tool.accept ? /image\/(jpeg|png)/.test(f.type) : f.type === "application/pdf" || /\.pdf$/i.test(f.name)));
  if (!wanted.length) return setStatus(tool.accept ? "Pick JPG or PNG images." : "Pick a PDF file.", true);

  setStatus("Reading…");
  const loaded = [];
  for (const file of wanted) {
    const entry = { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
    if (!tool.accept) {
      try {
        entry.meta = await pdf.info(entry.bytes);
        entry.pages = entry.meta.pages;
      } catch (err) {
        return setStatus(`${file.name}: ${err.message}`, true);
      }
    }
    loaded.push(entry);
  }

  files = tool.multiple ? [...files, ...loaded] : loaded.slice(0, 1);
  if (tool.fill) renderFields(tool.fill(files[0].meta));
  clearResults();
  setStatus("");
  update();
}

async function run() {
  const tool = TOOLS[current];
  $("run").disabled = true;
  clearResults();
  setStatus("Working…");

  try {
    const started = performance.now();
    const outputs = await tool.run(files, readFields());
    for (const out of outputs) {
      const url = URL.createObjectURL(new Blob([out.bytes], { type: "application/pdf" }));
      urls.push(url);
      const a = document.createElement("a");
      a.href = url;
      a.download = out.name;
      a.textContent = `⬇ ${out.name} (${size(out.bytes.length)})`;
      const li = document.createElement("li");
      li.append(a);
      $("results").append(li);
    }
    setStatus(`Done in ${Math.round(performance.now() - started)} ms.`);
    if (outputs.length === 1) $("results").querySelector("a").click();
  } catch (err) {
    console.error(err);
    setStatus(err.message, true);
  } finally {
    $("run").disabled = false;
  }
}

$("file-input").addEventListener("change", (e) => {
  addFiles(e.target.files);
  e.target.value = "";
});

const drop = $("drop");
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  addFiles(e.dataTransfer.files);
});

$("run").addEventListener("click", run);

selectTool(TOOLS[location.hash.slice(1)] ? location.hash.slice(1) : "merge");
