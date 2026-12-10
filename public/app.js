import * as pdfjsLib from "/vendor/pdfjs/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";

// ---------- Constants ----------

// Claude's high-resolution image limits (Claude 4.7 and later). Pages are
// rendered at exactly the size Claude will see, so the pixel coordinates it
// returns for ticks and crosses map straight back onto the page.
const MAX_EDGE = 2576;
const MAX_VISUAL_TOKENS = 4784;
const MAX_PAGES = 40;
const MAX_PAYLOAD_CHARS = 30_000_000; // stay under the API's 32 MB request cap
const HIGHLIGHT = "#ffd400";
const MARK_RED = "#d32f2f";

// ---------- DOM ----------

const $ = (id) => document.getElementById(id);
const setupEl = $("setup");
const workspaceEl = $("workspace");
const pagesEl = $("pages");
const resultsEmpty = $("resultsEmpty");
const resultsBody = $("resultsBody");
const showMarks = $("showMarks");

// ---------- State ----------

const state = {
  examFiles: [],
  schemeFiles: [],
  pages: [], // { el, bg, ink, marks, width, height, items: [] }
  tool: "pen",
  color: "#111111",
  size: 3,
  history: [],
  redo: [],
  results: null,
  storageKey: null,
  penSeen: false,
};

// ---------- Utilities ----------

function toast(message, ms = 5000) {
  const t = $("toast");
  t.textContent = message;
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), ms);
}

function roundHalfEven(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (Math.abs(d - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1;
  return Math.round(x);
}

// Port of the size Claude resizes an image to (largest aspect-preserving size
// within both the edge limit and the visual token limit).
function resizedSize(width, height, maxEdge = MAX_EDGE, maxTokens = MAX_VISUAL_TOKENS) {
  const fits = (w, h) =>
    Math.ceil(w / 28) * 28 <= maxEdge &&
    Math.ceil(h / 28) * 28 <= maxEdge &&
    Math.ceil(w / 28) * Math.ceil(h / 28) <= maxTokens;
  if (fits(width, height)) return [width, height];
  if (height > width) {
    const [h, w] = resizedSize(height, width, maxEdge, maxTokens);
    return [w, h];
  }
  const aspect = width / height;
  let lo = 1;
  let hi = width;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid, Math.max(roundHalfEven(mid / aspect), 1))) lo = mid;
    else hi = mid;
  }
  return [lo, Math.max(roundHalfEven(lo / aspect), 1)];
}

// Target size for a page: scale up to the edge limit, then fit the token limit.
function targetSize(w, h) {
  const k = MAX_EDGE / Math.max(w, h);
  return resizedSize(Math.round(w * k), Math.round(h * k));
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

const stripDataUrl = (url) => url.slice(url.indexOf(",") + 1);

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const isPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImage = (f) => f.type.startsWith("image/");
const isText = (f) => f.type.startsWith("text/") || /\.(txt|md)$/i.test(f.name);

// ---------- Upload ----------

function wireDrop(zone, input, onFiles) {
  zone.addEventListener("click", (e) => {
    if (e.target.closest(".paste")) return;
    input.click();
  });
  zone.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === zone) {
      e.preventDefault();
      input.click();
    }
  });
  input.addEventListener("change", () => {
    if (input.files.length) onFiles([...input.files]);
    input.value = "";
  });
  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.classList.add("over");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("over");
    if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
  });
}

wireDrop($("dropExam"), $("examInput"), (files) => {
  const ok = files.filter((f) => isPdf(f) || isImage(f));
  if (!ok.length) return toast("The exam paper must be a PDF or image files.");
  state.examFiles = ok;
  $("examName").textContent = ok.map((f) => f.name).join(", ");
  $("dropExam").classList.add("done");
  maybeStart();
});

wireDrop($("dropScheme"), $("schemeInput"), (files) => {
  const ok = files.filter((f) => isPdf(f) || isImage(f) || isText(f));
  if (!ok.length) return toast("The mark scheme must be a PDF, images or a text file.");
  state.schemeFiles = ok;
  $("schemeName").textContent = ok.map((f) => f.name).join(", ");
  $("dropScheme").classList.add("done");
  maybeStart();
});

$("schemeText").addEventListener("input", () => {
  $("dropScheme").classList.toggle("done", hasScheme());
});

const hasScheme = () => state.schemeFiles.length > 0 || $("schemeText").value.trim().length > 0;

// Open the workspace as soon as the exam is in; the mark scheme can follow.
let starting = false;
async function maybeStart() {
  if (!state.examFiles.length || starting || state.pages.length) {
    updateSchemeStatus();
    return;
  }
  starting = true;
  try {
    await buildPages(state.examFiles);
    setupEl.classList.add("hidden");
    workspaceEl.classList.remove("hidden");
    restoreSaved();
  } catch (err) {
    console.error(err);
    toast("Sorry, that exam paper could not be opened.");
    state.pages = [];
    pagesEl.innerHTML = "";
  } finally {
    starting = false;
    updateSchemeStatus();
  }
}

function updateSchemeStatus() {
  const s = $("schemeStatus");
  if (!s) return;
  s.textContent = hasScheme()
    ? `Mark scheme: ${state.schemeFiles.map((f) => f.name).join(", ") || "pasted text"}`
    : "No mark scheme added yet. Press New paper to add one, or drop it onto this panel.";
}

// Let the mark scheme be dropped onto the results panel too.
$("results").addEventListener("dragover", (e) => e.preventDefault());
$("results").addEventListener("drop", (e) => {
  e.preventDefault();
  const ok = [...e.dataTransfer.files].filter((f) => isPdf(f) || isImage(f) || isText(f));
  if (!ok.length) return;
  state.schemeFiles = ok;
  $("schemeName").textContent = ok.map((f) => f.name).join(", ");
  $("dropScheme").classList.add("done");
  updateSchemeStatus();
  toast("Mark scheme added.");
});

// ---------- Pages ----------

async function buildPages(files) {
  pagesEl.innerHTML = "";
  state.pages = [];
  state.history = [];
  state.redo = [];
  for (const file of files) {
    if (isPdf(file)) {
      const data = new Uint8Array(await file.arrayBuffer());
      const pdf = await pdfjsLib.getDocument({ data }).promise;
      for (let n = 1; n <= pdf.numPages; n++) {
        if (state.pages.length >= MAX_PAGES) break;
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const [w, h] = targetSize(base.width, base.height);
        const p = addPage(w, h);
        const ctx = p.bg.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        const viewport = page.getViewport({ scale: w / base.width });
        await page.render({ canvasContext: ctx, viewport }).promise;
      }
    } else if (isImage(file)) {
      if (state.pages.length >= MAX_PAGES) break;
      const img = await loadImage(file);
      const [w, h] = resizedSize(img.naturalWidth, img.naturalHeight);
      const p = addPage(w, h);
      const ctx = p.bg.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    }
  }
  if (state.pages.length >= MAX_PAGES) toast(`Only the first ${MAX_PAGES} pages were loaded.`);
  if (!state.pages.length) throw new Error("no pages");
  state.storageKey =
    "markmate:" + files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join("|");
}

function addPage(width, height) {
  const el = document.createElement("div");
  el.className = "page";
  const mk = (cls) => {
    const c = document.createElement("canvas");
    c.className = cls;
    c.width = width;
    c.height = height;
    el.appendChild(c);
    return c;
  };
  const bg = mk("bg");
  const ink = mk("ink");
  const marks = mk("marks"); // on top visually; pointer-events: none lets the pen reach the ink layer
  const label = document.createElement("span");
  label.className = "label";
  label.textContent = `Page ${state.pages.length + 1}`;
  el.appendChild(label);
  pagesEl.appendChild(el);

  const page = { el, bg, ink, marks, width, height, items: [], index: state.pages.length };
  state.pages.push(page);
  wireInk(page);
  applyToolClass(page);
  return page;
}

// ---------- Drawing ----------

const unit = (page) => page.width / 1000;

function strokeWidth(page, item, pressure) {
  const base = item.size * unit(page) * (item.tool === "highlighter" ? 5 : 1);
  if (item.tool === "highlighter" || item.pointer !== "pen") return base;
  return base * (0.4 + (pressure || 0.5) * 1.2);
}

function drawItem(ctx, page, item) {
  if (item.type === "text") {
    const fontPx = item.font;
    ctx.save();
    ctx.fillStyle = item.color;
    ctx.font = `${fontPx}px system-ui, sans-serif`;
    ctx.textBaseline = "top";
    item.text.split("\n").forEach((line, i) => {
      ctx.fillText(line, item.x, item.y + i * fontPx * 1.25);
    });
    ctx.restore();
    return;
  }
  const pts = item.points;
  if (!pts.length) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (item.tool === "highlighter") {
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = HIGHLIGHT;
    ctx.lineWidth = strokeWidth(page, item);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1]);
    ctx.stroke();
  } else {
    ctx.strokeStyle = item.color;
    if (pts.length === 1) {
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], strokeWidth(page, item, pts[0][2]) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 1; i < pts.length; i++) drawSegment(ctx, page, item, pts[i - 1], pts[i]);
  }
  ctx.restore();
}

function drawSegment(ctx, page, item, a, b) {
  ctx.lineCap = "round";
  ctx.strokeStyle = item.color;
  ctx.lineWidth = strokeWidth(page, item, (a[2] + b[2]) / 2);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function redrawInk(page) {
  const ctx = page.ink.getContext("2d");
  ctx.clearRect(0, 0, page.width, page.height);
  // Highlighter underneath, ink and text on top.
  for (const it of page.items) if (it.tool === "highlighter") drawItem(ctx, page, it);
  for (const it of page.items) if (it.tool !== "highlighter") drawItem(ctx, page, it);
}

function toPagePoint(page, e) {
  const r = page.ink.getBoundingClientRect();
  return [
    ((e.clientX - r.left) / r.width) * page.width,
    ((e.clientY - r.top) / r.height) * page.height,
    e.pressure || 0.5,
  ];
}

function hitTest(page, item, x, y, radius) {
  if (item.type === "text") {
    const lines = item.text.split("\n");
    const w = Math.max(...lines.map((l) => l.length)) * item.font * 0.55;
    const h = lines.length * item.font * 1.25;
    return x >= item.x - radius && x <= item.x + w + radius && y >= item.y - radius && y <= item.y + h + radius;
  }
  const r2 = (radius + strokeWidth(page, item) / 2) ** 2;
  return item.points.some(([px, py]) => (px - x) ** 2 + (py - y) ** 2 <= r2);
}

function wireInk(page) {
  let current = null;
  let erased = null;
  const ctx = page.ink.getContext("2d");

  page.ink.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "pen") state.penSeen = true;
    // Palm rejection: once a stylus has been used, ignore finger touches.
    if (state.penSeen && e.pointerType === "touch") return;
    if (state.tool === "hand") return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();

    const pt = toPagePoint(page, e);
    if (state.tool === "text") {
      openTextEntry(page, pt[0], pt[1]);
      return;
    }
    page.ink.setPointerCapture(e.pointerId);
    if (state.tool === "eraser") {
      erased = [];
      eraseAt(page, pt, erased);
      return;
    }
    current = {
      type: "stroke",
      tool: state.tool,
      color: state.color,
      size: state.size,
      pointer: e.pointerType,
      points: [pt],
    };
    page.items.push(current);
    if (current.tool === "highlighter") redrawInk(page);
    else drawItem(ctx, page, current);
  });

  page.ink.addEventListener("pointermove", (e) => {
    if (!current && !erased) return;
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events.length ? events : [e]) {
      const pt = toPagePoint(page, ev);
      if (erased) {
        eraseAt(page, pt, erased);
        continue;
      }
      const prev = current.points[current.points.length - 1];
      if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) < 0.8) continue;
      current.points.push(pt);
      if (current.tool !== "highlighter") drawSegment(ctx, page, current, prev, pt);
    }
    if (current?.tool === "highlighter") redrawInk(page);
  });

  const finish = () => {
    if (current) {
      pushHistory({ page: page.index, kind: "add", items: [current] });
      current = null;
    }
    if (erased) {
      if (erased.length) pushHistory({ page: page.index, kind: "remove", items: erased });
      erased = null;
    }
  };
  page.ink.addEventListener("pointerup", finish);
  page.ink.addEventListener("pointercancel", finish);
}

function eraseAt(page, [x, y], erased) {
  const radius = state.size * unit(page) * 3;
  const before = page.items.length;
  page.items = page.items.filter((it) => {
    if (hitTest(page, it, x, y, radius)) {
      erased.push(it);
      return false;
    }
    return true;
  });
  if (page.items.length !== before) redrawInk(page);
}

function openTextEntry(page, x, y, existing = null) {
  const r = page.ink.getBoundingClientRect();
  const scale = r.width / page.width;
  const fontPx = existing?.font ?? (14 + state.size * 1.5) * unit(page);
  const color = existing?.color ?? state.color;
  const ta = document.createElement("textarea");
  ta.className = "text-entry";
  ta.style.left = `${x * scale}px`;
  ta.style.top = `${y * scale}px`;
  ta.style.fontSize = `${fontPx * scale}px`;
  ta.style.color = color;
  ta.placeholder = "Type your answer";
  page.el.appendChild(ta);
  ta.focus();

  const commit = () => {
    const text = ta.value.replace(/\s+$/, "");
    ta.remove();
    if (!text) return;
    const item = { type: "text", x, y, text, color, font: fontPx };
    page.items.push(item);
    redrawInk(page);
    pushHistory({ page: page.index, kind: "add", items: [item] });
  };
  ta.addEventListener("blur", commit, { once: true });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ta.value = "";
      ta.blur();
    }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) ta.blur();
  });
}

// ---------- History ----------

function pushHistory(entry) {
  state.history.push(entry);
  state.redo = [];
  scheduleSave();
}

function applyEntry(entry, reverse) {
  const page = state.pages[entry.page];
  const adding = (entry.kind === "add") !== reverse;
  if (adding) page.items.push(...entry.items);
  else page.items = page.items.filter((it) => !entry.items.includes(it));
  redrawInk(page);
  scheduleSave();
}

function undo() {
  const e = state.history.pop();
  if (!e) return;
  applyEntry(e, true);
  state.redo.push(e);
}

function redo() {
  const e = state.redo.pop();
  if (!e) return;
  applyEntry(e, false);
  state.history.push(e);
}

$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);

function currentPageIndex() {
  const mid = window.innerHeight / 2;
  let best = 0;
  let bestDist = Infinity;
  state.pages.forEach((p, i) => {
    const r = p.el.getBoundingClientRect();
    const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

$("clearBtn").addEventListener("click", () => {
  const i = currentPageIndex();
  const page = state.pages[i];
  if (!page?.items.length) return;
  if (!confirm(`Clear everything you wrote on page ${i + 1}?`)) return;
  const items = page.items;
  page.items = [];
  redrawInk(page);
  pushHistory({ page: i, kind: "remove", items });
});

// ---------- Tools ----------

function applyToolClass(page) {
  page.el.classList.toggle("hand", state.tool === "hand");
  page.el.classList.toggle("text", state.tool === "text");
}

function setTool(tool) {
  state.tool = tool;
  document.querySelectorAll(".tool").forEach((b) => b.classList.toggle("active", b.dataset.tool === tool));
  state.pages.forEach(applyToolClass);
}

document.querySelectorAll(".tool").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));
document.querySelectorAll(".swatch").forEach((b) =>
  b.addEventListener("click", (e) => {
    e.preventDefault();
    state.color = b.dataset.color;
    document.querySelectorAll(".swatch").forEach((s) => s.classList.toggle("active", s === b));
    if (state.tool === "eraser" || state.tool === "highlighter" || state.tool === "hand") setTool("pen");
  }),
);
$("sizeInput").addEventListener("input", (e) => (state.size = Number(e.target.value)));

document.addEventListener("keydown", (e) => {
  if (e.target.matches("textarea, input")) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "z") {
    e.preventDefault();
    e.shiftKey ? redo() : undo();
  } else if (mod && e.key.toLowerCase() === "y") {
    e.preventDefault();
    redo();
  } else if (!mod && workspaceEl.offsetParent !== null) {
    const map = { p: "pen", h: "highlighter", t: "text", e: "eraser", s: "hand" };
    if (map[e.key.toLowerCase()]) setTool(map[e.key.toLowerCase()]);
  }
});

// ---------- Save and restore (in this browser only) ----------

let saveTimer;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 800);
}

function save() {
  if (!state.storageKey) return;
  try {
    const data = {
      items: state.pages.map((p) => p.items),
      results: state.results,
    };
    localStorage.setItem(state.storageKey, JSON.stringify(data));
  } catch {
    // Storage full: the work still lives on screen.
  }
}

function restoreSaved() {
  try {
    const raw = localStorage.getItem(state.storageKey);
    if (!raw) return;
    const data = JSON.parse(raw);
    data.items?.forEach((items, i) => {
      if (state.pages[i]) {
        state.pages[i].items = items;
        redrawInk(state.pages[i]);
      }
    });
    if (data.results) showResults(data.results);
    toast("Your earlier work on this paper has been restored.");
  } catch {
    /* ignore corrupt saves */
  }
}

// ---------- Marking ----------

function flattenPage(page, quality) {
  const c = document.createElement("canvas");
  c.width = page.width;
  c.height = page.height;
  const ctx = c.getContext("2d");
  ctx.drawImage(page.bg, 0, 0);
  ctx.drawImage(page.ink, 0, 0);
  return stripDataUrl(c.toDataURL("image/jpeg", quality));
}

async function schemeImageToJpeg(file) {
  const img = await loadImage(file);
  const [w, h] = resizedSize(img.naturalWidth, img.naturalHeight);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { mediaType: "image/jpeg", data: stripDataUrl(c.toDataURL("image/jpeg", 0.85)) };
}

async function buildMarkScheme() {
  const files = state.schemeFiles;
  const pasted = $("schemeText").value.trim();
  if (!files.length) return { kind: "text", text: pasted };

  const pdf = files.find(isPdf);
  if (pdf) {
    if (files.length > 1) toast("Using the PDF mark scheme only.");
    return { kind: "pdf", data: stripDataUrl(await fileToDataUrl(pdf)) };
  }
  const texts = files.filter(isText);
  if (texts.length) {
    const parts = await Promise.all(texts.map((f) => f.text()));
    return { kind: "text", text: [...parts, pasted].filter(Boolean).join("\n\n") };
  }
  const images = await Promise.all(files.filter(isImage).map(schemeImageToJpeg));
  return { kind: "images", images };
}

$("markBtn").addEventListener("click", markPaper);

async function markPaper() {
  if (!hasScheme()) {
    toast("Please add a mark scheme first (press New paper, or drop it on the right-hand panel).");
    return;
  }
  document.activeElement?.blur?.(); // commit any open text box

  const busy = $("busy");
  const timer = $("busyTimer");
  busy.classList.remove("hidden");
  $("busyText").textContent = "Marking your paper… this can take a minute or two.";
  const started = Date.now();
  const tick = setInterval(() => {
    timer.textContent = `${Math.round((Date.now() - started) / 1000)}s`;
  }, 1000);
  timer.textContent = "0s";

  try {
    const markScheme = await buildMarkScheme();
    let pages;
    for (const q of [0.85, 0.7, 0.55]) {
      pages = state.pages.map((p) => ({ data: flattenPage(p, q), width: p.width, height: p.height }));
      const size = pages.reduce((s, p) => s + p.data.length, 0) + JSON.stringify(markScheme).length;
      if (size < MAX_PAYLOAD_CHARS) break;
      pages = null;
    }
    if (!pages) throw new Error("This paper is too large to send in one go. Try fewer pages.");

    const res = await fetch("/api/mark", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pages, markScheme, extraInstructions: $("extraNotes")?.value ?? "" }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Marking failed (${res.status}).`);
    showResults(body);
    save();
  } catch (err) {
    console.error(err);
    toast(err.message || "Marking failed.", 8000);
  } finally {
    clearInterval(tick);
    busy.classList.add("hidden");
  }
}

// ---------- Results ----------

function drawSymbol(ctx, symbol, x, y, s) {
  ctx.save();
  ctx.strokeStyle = MARK_RED;
  ctx.lineWidth = s * 0.14;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (symbol === "cross") {
    ctx.moveTo(x - s / 2, y - s / 2);
    ctx.lineTo(x + s / 2, y + s / 2);
    ctx.moveTo(x + s / 2, y - s / 2);
    ctx.lineTo(x - s / 2, y + s / 2);
  } else {
    ctx.moveTo(x - s / 2, y);
    ctx.lineTo(x - s / 8, y + s / 2.5);
    ctx.lineTo(x + s / 2, y - s / 2);
    if (symbol === "partial") {
      ctx.moveTo(x - s / 3, y + s / 2);
      ctx.lineTo(x + s / 3, y - s / 6);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawMarks() {
  for (const page of state.pages) {
    const ctx = page.marks.getContext("2d");
    ctx.clearRect(0, 0, page.width, page.height);
  }
  if (!state.results) return;
  for (const q of state.results.questions) {
    for (const m of q.marks) {
      const page = state.pages[m.page - 1];
      if (!page) continue;
      drawSymbol(page.marks.getContext("2d"), m.symbol, m.nx * page.width, m.ny * page.height, 28 * unit(page));
    }
    // Put the question's score to the right of its marks on the first page they appear.
    const first = q.marks.find((m) => state.pages[m.page - 1]);
    if (!first) continue;
    const page = state.pages[first.page - 1];
    const ctx = page.marks.getContext("2d");
    const s = 28 * unit(page);
    const right = Math.max(
      ...q.marks.filter((m) => m.page === first.page && Math.abs(m.ny - first.ny) < 0.03).map((m) => m.nx),
    );
    ctx.save();
    ctx.fillStyle = MARK_RED;
    ctx.font = `bold ${18 * unit(page)}px system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    const label = `${q.awarded}/${q.max_marks}`;
    const tx = Math.min(right * page.width + s * 0.9, page.width - ctx.measureText(label).width - 4);
    ctx.fillText(label, tx, first.ny * page.height);
    ctx.restore();
  }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function list(items, cls = "") {
  if (!items?.length) return "";
  return `<ul class="${cls}">${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`;
}

function showResults(r) {
  state.results = r;
  const pct = r.total_available ? Math.round((r.total_awarded / r.total_available) * 100) : 0;

  const questions = r.questions
    .map(
      (q, i) => `
      <div class="q" data-i="${i}">
        <div class="q-head">
          <span class="q-name">Q${escapeHtml(q.question)} <span class="small">p.${q.page}</span></span>
          <span class="q-mark ${q.awarded === q.max_marks ? "full" : ""}">${q.awarded}/${q.max_marks}</span>
        </div>
        ${q.confidence !== "high" ? `<span class="conf">${q.confidence} confidence: check this one</span>` : ""}
        <p>${escapeHtml(q.feedback)}</p>
        ${list(q.points_met, "met")}
        ${list(q.points_missed, "missed")}
      </div>`,
    )
    .join("");

  resultsBody.innerHTML = `
    <div class="score">
      <div class="big">${r.total_awarded} / ${r.total_available}</div>
      <div class="pct">${pct}%</div>
      <div class="bar"><span style="width:${pct}%"></span></div>
    </div>
    <h4 class="section-title">Overall</h4>
    <p>${escapeHtml(r.overall_feedback)}</p>
    ${r.strengths?.length ? `<h4 class="section-title">Strengths</h4>${list(r.strengths)}` : ""}
    ${r.next_steps?.length ? `<h4 class="section-title">Next steps</h4>${list(r.next_steps)}` : ""}
    <h4 class="section-title">Question by question</h4>
    ${questions || "<p>No questions were found on the paper.</p>"}
    <div class="actions">
      <button id="remarkBtn">Re-mark</button>
      <button id="printBtn">Print or save as PDF</button>
      <button id="backBtn" class="ghost">Hide results</button>
    </div>
    <p class="disclaimer">AI marking can make mistakes. Use it for practice and check any marks that look wrong against the mark scheme.</p>
  `;
  resultsEmpty.classList.add("hidden");
  resultsBody.classList.remove("hidden");
  showMarks.disabled = false;
  showMarks.checked = true;
  state.pages.forEach((p) => p.marks.classList.remove("hidden"));
  drawMarks();

  resultsBody.querySelectorAll(".q").forEach((el) =>
    el.addEventListener("click", () => {
      const q = r.questions[Number(el.dataset.i)];
      const page = state.pages[q.page - 1];
      if (!page) return;
      page.el.scrollIntoView({ behavior: "smooth", block: "start" });
      page.el.classList.remove("flash");
      void page.el.offsetWidth;
      page.el.classList.add("flash");
    }),
  );
  $("remarkBtn").addEventListener("click", markPaper);
  $("printBtn").addEventListener("click", printMarked);
  $("backBtn").addEventListener("click", () => {
    resultsBody.classList.add("hidden");
    resultsEmpty.classList.remove("hidden");
  });
}

showMarks.addEventListener("change", () => {
  state.pages.forEach((p) => p.marks.classList.toggle("hidden", !showMarks.checked));
});

function printMarked() {
  let area = $("printArea");
  if (!area) {
    area = document.createElement("div");
    area.id = "printArea";
    document.body.appendChild(area);
  }
  const r = state.results;
  const summary = r
    ? `<div class="print-summary"><h1>Marked paper: ${r.total_awarded} / ${r.total_available}</h1>
       <p>${escapeHtml(r.overall_feedback)}</p>
       ${r.questions.map((q) => `<p><strong>Q${escapeHtml(q.question)}: ${q.awarded}/${q.max_marks}</strong> ${escapeHtml(q.feedback)}</p>`).join("")}</div>`
    : "";
  const imgs = state.pages
    .map((p) => {
      const c = document.createElement("canvas");
      c.width = p.width;
      c.height = p.height;
      const ctx = c.getContext("2d");
      ctx.drawImage(p.bg, 0, 0);
      ctx.drawImage(p.ink, 0, 0);
      if (showMarks.checked) ctx.drawImage(p.marks, 0, 0);
      return `<img src="${c.toDataURL("image/jpeg", 0.9)}" alt="Page" />`;
    })
    .join("");
  area.innerHTML = summary + imgs;
  // Wait for the images to decode before opening the print dialog.
  Promise.all([...area.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))).then(() => window.print());
}

// ---------- New paper ----------

$("newBtn").addEventListener("click", () => {
  if (!confirm("Start a new paper? Your writing on this one is saved in this browser.")) return;
  save();
  state.pages = [];
  state.examFiles = [];
  state.results = null;
  pagesEl.innerHTML = "";
  resultsBody.classList.add("hidden");
  resultsEmpty.classList.remove("hidden");
  showMarks.disabled = true;
  $("examName").textContent = "No file yet";
  $("dropExam").classList.remove("done");
  workspaceEl.classList.add("hidden");
  setupEl.classList.remove("hidden");
});

window.addEventListener("beforeunload", save);
