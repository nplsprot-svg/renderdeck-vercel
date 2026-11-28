const MAX_ACCOUNT_JOBS = 20;
const MAX_RENDER_JOBS = 15;
const CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB per part (~2.67 MB base64, aman di bawah limit 4.5 MB Vercel)
const MAX_FILE_BYTES = 60 * 1024 * 1024; // 60 MB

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
  fileObj: null,
  runs: [],
  selectedRunId: null,
  autoTimer: null
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const elSlotGrid = $("#slot-grid");
const elQuotaReadout = $("#quota-readout");
const elJobs = $("#jobs-in");
const elFormat = $("#out-format");
const elRepoUrl = $("#repo-url");
const elSource = $("#source-code");
const elFile = $("#file-upload");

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

function formatSize(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + " MB";
  return Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || "");
      resolve(s.includes(",") ? s.split(",")[1] : "");
    };
    reader.onerror = () => reject(new Error("Gagal membaca file di browser."));
    reader.readAsDataURL(blob);
  });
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

function detectClientHint() {
  if (state.fileObj) {
    const fn = state.fileObj.name;
    const low = fn.toLowerCase();
    const sz = formatSize(state.fileObj.size);
    const parts = state.fileObj.size > CHUNK_BYTES ? (" | " + Math.ceil(state.fileObj.size / CHUNK_BYTES) + " part") : "";
    if (low.endsWith(".zip")) return { src: fn + " (" + sz + parts + ")", eng: "ZIP (Auto-detect di runner)" };
    if (low.endsWith(".json")) return { src: fn + " (" + sz + ")", eng: "Lottie JSON" };
    if (low.endsWith(".py")) return { src: fn + " (" + sz + ")", eng: "Manim Python" };
    return { src: fn + " (" + sz + ")", eng: "HTML / Canvas / SVG" };
  }
  const url = elRepoUrl.value.trim();
  if (url) return { src: url.replace(/^https?:\/\/github\.com\//i, ""), eng: "GitHub Repo (Auto-detect)" };
  const txt = elSource.value.trim();
  if (txt) {
    if (txt.startsWith("{") && txt.includes('"layers"')) return { src: "Kode tempel", eng: "Lottie JSON" };
    if (/\bfrom\s+manim\b|\bimport\s+manim\b/.test(txt)) return { src: "Kode tempel", eng: "Manim Python" };
    return { src: "Kode tempel", eng: "HTML / Canvas / 3D" };
  }
  return { src: "Belum dipilih", eng: "Auto-detect di runner" };
}

function updateSummary() {
  const jobs = Math.min(MAX_RENDER_JOBS, Math.max(1, Number(elJobs.value) || 15));
  $("#jobs-val").textContent = jobs + " job";
  renderQuotaSlots(jobs);

  const hint = detectClientHint();
  $("#sum-source").textContent = hint.src;
  $("#sum-engine").textContent = hint.eng;
  $("#sum-format").textContent = elFormat.value.toUpperCase();
  $("#sum-jobs").textContent = jobs + " runner (" + (jobs * 4) + " vCPU)";
  $("#sum-free").textContent = (MAX_ACCOUNT_JOBS - jobs) + " slot aman";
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
    if (data.requiresKey) $("#pin-wrap").style.display = "flex";
  } catch (_err) {
    $("#server-repo").textContent = "Mode lokal / API belum aktif";
  }
}

async function submitRender() {
  const btn = $("#btn-submit");
  btn.disabled = true;

  try {
    const headers = { "Content-Type": "application/json" };
    const pin = $("#access-key").value.trim();
    if (pin) headers["x-access-key"] = pin;

    const basePayload = {
      repoUrl: elRepoUrl.value.trim(),
      format: elFormat.value,
      jobs: Math.min(MAX_RENDER_JOBS, Math.max(1, Number(elJobs.value))),
      width: $("#width-in").value ? Number($("#width-in").value) : 0,
      height: $("#height-in").value ? Number($("#height-in").value) : 0,
      fps: $("#fps-in").value ? Number($("#fps-in").value) : 0,
      totalFrames: $("#frames-in").value ? Number($("#frames-in").value) : 0,
      composition: $("#comp-in").value.trim(),
      audioPath: $("#audio-in").value.trim()
    };

    if (state.fileObj && state.fileObj.size > CHUNK_BYTES) {
      // Chunked upload 2 MB per request
      const jobId = "job-" + Date.now().toString(36);
      const totalParts = Math.ceil(state.fileObj.size / CHUNK_BYTES);
      for (let i = 0; i < totalParts; i++) {
        const pct = Math.round(((i + 1) / totalParts) * 100);
        showBanner("#submit-status", "warn", "Mengunggah " + state.fileObj.name + " — bagian " + (i + 1) + "/" + totalParts + " (" + pct + "%)...");
        const slice = state.fileObj.slice(i * CHUNK_BYTES, Math.min(state.fileObj.size, (i + 1) * CHUNK_BYTES));
        const partBase64 = await blobToBase64(slice);
        const upRes = await fetch("/api/upload-part", {
          method: "POST",
          headers,
          body: JSON.stringify({ jobId, partIndex: i, totalParts, partBase64 })
        });
        const upData = await upRes.json();
        if (!upRes.ok) throw new Error(upData.error || "Gagal unggah bagian " + (i + 1));
      }
      showBanner("#submit-status", "warn", "Semua bagian terunggah. Memicu render di GitHub Actions...");
      basePayload.jobId = jobId;
      basePayload.chunkedUpload = true;
      basePayload.sourcePath = "jobs/" + jobId + "/parts";
    } else if (state.fileObj) {
      showBanner("#submit-status", "warn", "Mengunggah " + state.fileObj.name + " & memicu auto-detect...");
      basePayload.fileName = state.fileObj.name;
      basePayload.fileBase64 = await blobToBase64(state.fileObj);
    } else {
      showBanner("#submit-status", "warn", "Mengirim sumber & memicu auto-detect di GitHub Actions...");
      basePayload.sourceContent = elSource.value;
    }

    const res = await fetch("/api/submit", {
      method: "POST",
      headers,
      body: JSON.stringify(basePayload)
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

elFile.addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) {
    showBanner("#submit-status", "err", "File terlalu besar (" + formatSize(file.size) + "). Maksimal 60 MB lewat chunked upload, atau gunakan URL repo GitHub.");
    elFile.value = "";
    return;
  }
  hideBanner("#submit-status");
  state.fileObj = file;
  const mode = file.size > CHUNK_BYTES ? (" — otomatis dipecah jadi " + Math.ceil(file.size / CHUNK_BYTES) + " bagian x 2 MB") : "";
  $("#file-hint").textContent = "Siap diunggah: " + file.name + " (" + formatSize(file.size) + mode + ")";
  updateSummary();
});

[elJobs, elFormat, elRepoUrl, elSource].forEach((el) => el.addEventListener("input", updateSummary));

$("#btn-submit").addEventListener("click", submitRender);
$("#btn-sample").addEventListener("click", () => {
  state.fileObj = null;
  elFile.value = "";
  elRepoUrl.value = "";
  elSource.value = SAMPLE_HTML;
  $("#frames-in").value = "150";
  updateSummary();
  showBanner("#submit-status", "ok", "Contoh animasi Canvas HTML dimuat (150 frame). Klik Mulai render.");
});

$("#btn-clear").addEventListener("click", () => {
  state.fileObj = null;
  elFile.value = "";
  elRepoUrl.value = "";
  elSource.value = "";
  $("#file-hint").textContent = "Mendukung .zip hingga 60 MB (otomatis dipecah per 2 MB jika di atas 2 MB).";
  hideBanner("#submit-status");
  updateSummary();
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

updateSummary();
loadConfig();
