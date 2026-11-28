const MAX_ACCOUNT_JOBS = 20;
const MAX_RENDER_JOBS = 15;

const ENGINE_META = {
  html: { label: "HTML / Canvas / 3D", compLabel: "Nama output", compDefault: "web-motion", entryDefault: "index.html", paste: true },
  lottie: { label: "Lottie JSON", compLabel: "Background hex", compDefault: "#FFFFFF", entryDefault: "animation.json", paste: true },
  manim: { label: "Manim Python", compLabel: "Nama class Scene", compDefault: "MainScene", entryDefault: "scene.py", paste: true },
  remotion: { label: "Remotion", compLabel: "Composition ID", compDefault: "WhaleShort", entryDefault: "src/index.ts", paste: false },
  hyperframes: { label: "HyperFrames", compLabel: "Nama output", compDefault: "hyperframes-clip", entryDefault: "index.html", paste: false }
};

const SAMPLE_HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#1C1B18}
canvas{display:block;width:100%;height:100%}
</style></head>
<body><canvas id="c"></canvas><script>
const c = document.getElementById("c"), ctx = c.getContext("2d");
c.width = window.innerWidth; c.height = window.innerHeight;
window.__seek = (frame, fps) => {
  const t = frame / fps;
  ctx.fillStyle = "#1C1B18";
  ctx.fillRect(0, 0, c.width, c.height);
  const cx = c.width / 2, cy = c.height / 2;
  for (let i = 0; i < 12; i++) {
    const a = t * 1.6 + (i * Math.PI * 2) / 12;
    const r = 140 + Math.sin(t * 3 + i) * 50;
    ctx.fillStyle = i % 2 === 0 ? "#C84B31" : "#F4F1EA";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#F4F1EA";
  ctx.font = "700 64px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("FRAME " + frame, cx, cy + 20);
};
window.__seek(0, 30);
</script></body></html>`;

const state = {
  engine: "html",
  uploadedFileName: "",
  runs: [],
  selectedRunId: null,
  autoTimer: null
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const elSlotGrid = $("#slot-grid");
const elQuotaReadout = $("#quota-readout");
const elJobs = $("#jobs-in");
const elWidth = $("#width-in");
const elHeight = $("#height-in");
const elFps = $("#fps-in");
const elDuration = $("#duration-in");
const elFrames = $("#frames-in");
const elFormat = $("#out-format");
const elEntry = $("#entry-path");
const elComp = $("#comp-in");
const elAudio = $("#audio-in");
const elSource = $("#source-code");

function showBanner(id, type, msg) {
  const el = $(id);
  el.className = "status-banner show " + type;
  el.textContent = msg;
}

function hideBanner(id) {
  const el = $(id);
  el.className = "status-banner";
  el.textContent = "";
}

function renderQuotaSlots(jobs) {
  elSlotGrid.textContent = "";
  for (let i = 0; i < MAX_ACCOUNT_JOBS; i++) {
    const s = document.createElement("div");
    if (i < jobs) s.className = "slot active";
    else if (i >= MAX_RENDER_JOBS) s.className = "slot reserved";
    else s.className = "slot";
    elSlotGrid.appendChild(s);
  }
  elQuotaReadout.textContent = jobs + " dipakai render | " + (MAX_ACCOUNT_JOBS - jobs) + " slot bebas untuk repo lain";
}

function updateSummary() {
  const jobs = Math.min(MAX_RENDER_JOBS, Math.max(1, Number(elJobs.value) || 15));
  const total = Math.max(1, Number(elFrames.value) || 1);
  const fps = Number(elFps.value) || 30;
  const w = Number(elWidth.value) || 1080;
  const h = Number(elHeight.value) || 1920;

  $("#jobs-val").textContent = jobs + " job";
  renderQuotaSlots(jobs);

  $("#sum-engine").textContent = ENGINE_META[state.engine].label;
  $("#sum-res").textContent = w + "x" + h + " @ " + fps + " fps";
  $("#sum-frames").textContent = total + " frame (" + (total / fps).toFixed(1) + "s)";
  $("#sum-jobs").textContent = jobs + " runner (" + (jobs * 4) + " vCPU)";
  $("#sum-per-job").textContent = "~" + Math.ceil(total / jobs) + " frame";
  $("#sum-free").textContent = (MAX_ACCOUNT_JOBS - jobs) + " slot aman";

  const lines = [];
  for (let i = 0; i < jobs; i++) {
    const start = Math.floor((i * total) / jobs);
    const end = i === jobs - 1 ? total - 1 : Math.floor(((i + 1) * total) / jobs) - 1;
    if (start <= end) {
      lines.push("chunk-" + String(i).padStart(2, "0") + "  f" + start + " -> f" + end + "  (" + (end - start + 1) + " frame)");
    }
  }
  $("#chunk-preview").textContent = lines.join("\n");
}

function selectEngine(eng) {
  state.engine = eng;
  const meta = ENGINE_META[eng];
  $$(".engine-btn").forEach((b) => {
    const on = b.dataset.engine === eng;
    b.classList.toggle("selected", on);
    b.setAttribute("aria-checked", on ? "true" : "false");
  });
  $("#comp-label").textContent = meta.compLabel;
  elComp.value = meta.compDefault;
  elEntry.placeholder = meta.entryDefault;
  $("#paste-wrap").style.display = meta.paste ? "flex" : "none";
  updateSummary();
}

async function loadConfig() {
  try {
    const res = await fetch("/api/config");
    const data = await res.json();
    if (!data.configured) {
      $("#server-repo").textContent = "Belum terhubung ke GitHub";
      showBanner("#env-banner", "warn", "Isi GITHUB_TOKEN, GITHUB_OWNER, dan GITHUB_REPO di Vercel Environment Variables lalu redeploy.");
    } else {
      $("#server-repo").textContent = "Repo: " + data.repo + " (maks. " + data.maxJobs + " job)";
      hideBanner("#env-banner");
    }
    if (data.requiresKey) {
      $("#pin-wrap").style.display = "flex";
    }
  } catch (err) {
    $("#server-repo").textContent = "Mode lokal / API belum aktif";
    showBanner("#env-banner", "warn", "API Vercel tidak merespons. Jalankan lewat `vercel dev` atau setelah deploy ke Vercel.");
  }
}

async function submitRender() {
  const btn = $("#btn-submit");
  btn.disabled = true;
  showBanner("#submit-status", "warn", "Mengirim proyek & memicu GitHub Actions...");

  try {
    const headers = { "Content-Type": "application/json" };
    const pin = $("#access-key").value.trim();
    if (pin) headers["x-access-key"] = pin;

    const payload = {
      engine: state.engine,
      entryPath: elEntry.value.trim(),
      sourceContent: ENGINE_META[state.engine].paste ? elSource.value : "",
      fileName: state.uploadedFileName,
      composition: elComp.value.trim(),
      audioPath: elAudio.value.trim(),
      width: Number(elWidth.value),
      height: Number(elHeight.value),
      fps: Number(elFps.value),
      totalFrames: Number(elFrames.value),
      jobs: Math.min(MAX_RENDER_JOBS, Math.max(1, Number(elJobs.value))),
      format: elFormat.value
    };

    const res = await fetch("/api/submit", {
      method: "POST",
      headers,
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "HTTP " + res.status);

    showBanner("#submit-status", "ok", data.message + " Buka tab Antrean & Unduh untuk memantau.");
  } catch (err) {
    showBanner("#submit-status", "err", "Gagal: " + err.message);
  } finally {
    btn.disabled = false;
  }
}

function statusClass(status, conclusion) {
  if (status !== "completed") return "running";
  return conclusion === "success" ? "success" : "failure";
}

function statusLabel(status, conclusion) {
  if (status === "queued") return "antre";
  if (status === "in_progress") return "jalan";
  if (conclusion === "success") return "selesai";
  if (conclusion === "cancelled") return "batal";
  return conclusion || status;
}

async function loadRuns() {
  hideBanner("#monitor-status");
  try {
    const res = await fetch("/api/runs");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
    state.runs = data.runs || [];
    renderRuns();
    if (state.runs.length) {
      const keep = state.runs.some((r) => r.id === state.selectedRunId);
      selectRun(keep ? state.selectedRunId : state.runs[0].id);
    }
  } catch (err) {
    showBanner("#monitor-status", "err", "Gagal memuat antrean: " + err.message);
  }
}

function renderRuns() {
  const box = $("#run-list");
  box.textContent = "";
  if (!state.runs.length) {
    const e = document.createElement("div");
    e.className = "empty-state";
    e.textContent = "Belum ada riwayat render di repo ini.";
    box.appendChild(e);
    return;
  }
  state.runs.forEach((run) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "run-item" + (run.id === state.selectedRunId ? " selected" : "");
    btn.addEventListener("click", () => selectRun(run.id));

    const left = document.createElement("div");
    const t = document.createElement("span");
    t.className = "run-title";
    t.textContent = (run.name || "Render") + " #" + run.run_number;
    const m = document.createElement("span");
    m.className = "run-meta";
    m.textContent = new Date(run.created_at).toLocaleString("id-ID");
    left.appendChild(t);
    left.appendChild(m);

    const pill = document.createElement("span");
    pill.className = "pill " + statusClass(run.status, run.conclusion);
    pill.textContent = statusLabel(run.status, run.conclusion);

    btn.appendChild(left);
    btn.appendChild(pill);
    box.appendChild(btn);
  });
}

async function selectRun(runId) {
  state.selectedRunId = runId;
  renderRuns();
  const run = state.runs.find((r) => r.id === runId);
  $("#detail-title").textContent = run ? ("Run #" + run.run_number) : "Detail";
  $("#btn-cancel").style.display = (run && run.status !== "completed") ? "inline-flex" : "none";

  const detail = $("#run-detail");
  detail.textContent = "";
  const ld = document.createElement("div");
  ld.className = "empty-state";
  ld.textContent = "Memuat detail chunk & file hasil...";
  detail.appendChild(ld);

  try {
    const res = await fetch("/api/runs?runId=" + encodeURIComponent(runId));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "HTTP " + res.status);

    detail.textContent = "";
    const jobs = data.jobs || [];
    const arts = data.artifacts || [];

    const done = jobs.filter((j) => j.conclusion === "success").length;
    const fail = jobs.filter((j) => j.conclusion === "failure").length;
    const meta = document.createElement("div");
    meta.className = "field-hint";
    meta.textContent = "Job: " + jobs.length + " | Selesai: " + done + " | Gagal: " + fail;
    detail.appendChild(meta);

    const matrix = document.createElement("div");
    matrix.className = "jobs-matrix";
    jobs.forEach((j) => {
      const c = document.createElement("div");
      c.className = "job-cell " + statusClass(j.status, j.conclusion);
      const nm = document.createElement("strong");
      nm.textContent = j.name;
      const st = document.createElement("span");
      st.textContent = statusLabel(j.status, j.conclusion);
      c.appendChild(nm);
      c.appendChild(st);
      matrix.appendChild(c);
    });
    detail.appendChild(matrix);

    const h4 = document.createElement("h4");
    h4.className = "sub-label";
    h4.textContent = "File hasil (" + arts.length + ")";
    detail.appendChild(h4);

    const finals = arts.filter((a) => !a.name.startsWith("chunk-"));
    const list = finals.length ? finals : arts.slice(0, 5);
    if (!list.length) {
      const emp = document.createElement("div");
      emp.className = "field-hint";
      emp.textContent = "Belum ada video final yang selesai diunggah.";
      detail.appendChild(emp);
    } else {
      list.forEach((art) => {
        const row = document.createElement("div");
        row.className = "artifact-row";
        const info = document.createElement("div");
        const nm = document.createElement("strong");
        nm.style.display = "block";
        nm.textContent = art.name;
        const sz = document.createElement("span");
        sz.className = "run-meta";
        sz.textContent = (art.size_in_bytes / 1024 / 1024).toFixed(2) + " MB";
        info.appendChild(nm);
        info.appendChild(sz);

        const dl = document.createElement("a");
        dl.className = "btn btn-primary";
        dl.style.minHeight = "36px";
        dl.style.padding = "6px 12px";
        dl.href = "/api/download?artifactId=" + encodeURIComponent(art.id) + "&name=" + encodeURIComponent(art.name);
        dl.textContent = "Unduh ZIP";
        row.appendChild(info);
        row.appendChild(dl);
        detail.appendChild(row);
      });
    }
  } catch (err) {
    detail.textContent = "";
    showBanner("#monitor-status", "err", "Gagal memuat detail: " + err.message);
  }
}

async function cancelRun() {
  if (!state.selectedRunId) return;
  const headers = { "Content-Type": "application/json" };
  const pin = $("#access-key").value.trim();
  if (pin) headers["x-access-key"] = pin;

  try {
    const res = await fetch("/api/cancel", {
      method: "POST",
      headers,
      body: JSON.stringify({ runId: state.selectedRunId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
    showBanner("#monitor-status", "ok", "Permintaan batal dikirim.");
    setTimeout(loadRuns, 3000);
  } catch (err) {
    showBanner("#monitor-status", "err", "Gagal membatalkan: " + err.message);
  }
}

function switchTab(tab) {
  $$(".tab-btn").forEach((b) => b.setAttribute("aria-selected", b.id === "tab-" + tab ? "true" : "false"));
  $$(".panel-view").forEach((v) => v.classList.toggle("active", v.id === "view-" + tab));
  if (tab === "monitor") loadRuns();
}

$("#tab-render").addEventListener("click", () => switchTab("render"));
$("#tab-monitor").addEventListener("click", () => switchTab("monitor"));
$("#engine-list").addEventListener("click", (e) => {
  const b = e.target.closest(".engine-btn");
  if (b) selectEngine(b.dataset.engine);
});

$("#file-upload").addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  state.uploadedFileName = file.name;
  const reader = new FileReader();
  reader.onload = () => {
    elSource.value = String(reader.result || "");
    $("#file-hint").textContent = "File siap dikirim: " + file.name;
  };
  reader.readAsText(file);
});

$("#preset-res").addEventListener("change", (e) => {
  if (e.target.value !== "custom") {
    const [w, h] = e.target.value.split("x");
    elWidth.value = w;
    elHeight.value = h;
    updateSummary();
  }
});

[elWidth, elHeight].forEach((el) => el.addEventListener("input", () => {
  $("#preset-res").value = "custom";
  updateSummary();
}));

elDuration.addEventListener("input", () => {
  elFrames.value = Math.round(Math.max(0.5, Number(elDuration.value) || 1) * (Number(elFps.value) || 30));
  updateSummary();
});

elFrames.addEventListener("input", () => {
  elDuration.value = (Math.max(1, Number(elFrames.value) || 1) / (Number(elFps.value) || 30)).toFixed(1);
  updateSummary();
});

elFps.addEventListener("change", () => {
  elFrames.value = Math.round(Math.max(0.5, Number(elDuration.value) || 1) * (Number(elFps.value) || 30));
  updateSummary();
});

elJobs.addEventListener("input", updateSummary);
$("#btn-submit").addEventListener("click", submitRender);
$("#btn-sample").addEventListener("click", () => {
  selectEngine("html");
  elSource.value = SAMPLE_HTML;
  state.uploadedFileName = "sample-orbit.html";
  elDuration.value = "5";
  elFrames.value = "150";
  updateSummary();
  showBanner("#submit-status", "ok", "Contoh animasi Canvas HTML dimuat (150 frame). Klik Mulai render untuk tes.");
});

$("#btn-refresh").addEventListener("click", loadRuns);
$("#btn-cancel").addEventListener("click", cancelRun);
$("#btn-auto").addEventListener("click", () => {
  const b = $("#btn-auto");
  if (state.autoTimer) {
    clearInterval(state.autoTimer);
    state.autoTimer = null;
    b.setAttribute("aria-pressed", "false");
    b.textContent = "Auto-cek: Mati";
  } else {
    loadRuns();
    state.autoTimer = setInterval(loadRuns, 15000);
    b.setAttribute("aria-pressed", "true");
    b.textContent = "Auto-cek: 15 dtk";
  }
});

selectEngine("html");
loadConfig();
