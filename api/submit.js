const { MAX_RENDER_JOBS, getEnv, checkAccess, ghFetch, putRepoFile } = require("./_gh");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!checkAccess(req)) {
    return res.status(401).json({ error: "PIN akses salah atau belum diisi." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const { branch } = getEnv();

    const width = body.width ? Math.min(3840, Math.max(240, Number(body.width))) : 0;
    const height = body.height ? Math.min(3840, Math.max(240, Number(body.height))) : 0;
    const fps = [24, 30, 60].includes(Number(body.fps)) ? Number(body.fps) : 0;
    const totalFrames = body.totalFrames ? Math.min(36000, Math.max(1, Math.floor(Number(body.totalFrames)))) : 0;
    const jobs = Math.min(MAX_RENDER_JOBS, Math.max(1, Math.floor(Number(body.jobs) || MAX_RENDER_JOBS)));
    const format = ["mp4", "webm", "gif"].includes(body.format) ? body.format : "mp4";
    const glBackend = body.glBackend === "angle" ? "angle" : "swiftshader";

    const rawJobId = String(body.jobId || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const jobId = rawJobId || ("job-" + Date.now().toString(36));
    let sourcePath = String(body.sourcePath || "").trim();
    const repoUrl = String(body.repoUrl || "").trim();
    const composition = String(body.composition || "").trim();
    const audioPath = String(body.audioPath || "").trim();

    if (repoUrl && !/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+/i.test(repoUrl)) {
      return res.status(400).json({ error: "URL repo harus link GitHub publik (https://github.com/user/repo)." });
    }

    // 1. Pre-uploaded chunked ZIP (jobs/<jobId>/parts)
    if (body.chunkedUpload && sourcePath) {
      // Parts already committed via /api/upload-part
    }
    // 2. Single-request file upload (<= 2.5 MB)
    else if (body.fileBase64 && typeof body.fileBase64 === "string") {
      if (body.fileBase64.length > 3_800_000) {
        return res.status(413).json({ error: "File besar harus dikirim lewat mode chunked upload." });
      }
      const safeName = String(body.fileName || "project.zip").replace(/[^a-zA-Z0-9._-]/g, "_");
      sourcePath = `jobs/${jobId}/${safeName}`;
      await putRepoFile(sourcePath, body.fileBase64, `Upload ${safeName} (${jobId})`, branch);
    }
    // 3. Pasted text source (HTML / Lottie JSON / Manim Python)
    else if (body.sourceContent && typeof body.sourceContent === "string" && body.sourceContent.trim()) {
      const text = body.sourceContent;
      let ext = "html";
      const t = text.trim();
      if (t.startsWith("{") && t.includes('"layers"')) ext = "json";
      else if (/\bfrom\s+manim\b|\bimport\s+manim\b/.test(t)) ext = "py";
      const safeName = String(body.fileName || `motion.${ext}`).replace(/[^a-zA-Z0-9._-]/g, "_");
      sourcePath = `jobs/${jobId}/${safeName}`;
      const b64 = Buffer.from(text, "utf8").toString("base64");
      await putRepoFile(sourcePath, b64, `Paste ${safeName} (${jobId})`, branch);
    }

    if (!sourcePath && !repoUrl) {
      return res.status(400).json({ error: "Upload file (.zip/.html/.json/.py), tempel kode, atau masukkan URL repo GitHub." });
    }

    const workflowFile = String(body.workflowFile || "motion-render.yml").replace(/^.*\//, "");
    await ghFetch(`/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: branch,
        inputs: {
          job_id: jobId,
          source_path: sourcePath,
          repo_url: repoUrl,
          composition,
          width: width ? String(width) : "",
          height: height ? String(height) : "",
          fps: fps ? String(fps) : "",
          total_frames: totalFrames ? String(totalFrames) : "",
          chunks: String(jobs),
          format,
          gl_backend: glBackend,
          audio_path: audioPath
        }
      })
    });

    res.status(200).json({
      ok: true,
      jobId,
      sourcePath: sourcePath || repoUrl,
      jobs,
      message: `Job ${jobId} dikirim ke GitHub Actions (auto-detect engine, maks. ${jobs} job paralel).`
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "Gagal memicu render." });
  }
};
