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

    const allowedEngines = ["html", "lottie", "manim", "remotion", "hyperframes"];
    const engine = allowedEngines.includes(body.engine) ? body.engine : "html";
    const width = Math.min(3840, Math.max(240, Number(body.width) || 1080));
    const height = Math.min(3840, Math.max(240, Number(body.height) || 1920));
    const fps = [24, 30, 60].includes(Number(body.fps)) ? Number(body.fps) : 30;
    const totalFrames = Math.min(36000, Math.max(1, Math.floor(Number(body.totalFrames) || 300)));
    const jobs = Math.min(MAX_RENDER_JOBS, Math.max(1, Math.floor(Number(body.jobs) || MAX_RENDER_JOBS)));
    const format = ["mp4", "webm", "gif"].includes(body.format) ? body.format : "mp4";
    const glBackend = body.glBackend === "angle" ? "angle" : "swiftshader";

    const jobId = "job-" + Date.now().toString(36);
    let entryPath = String(body.entryPath || "").trim();
    const composition = String(body.composition || "Main").trim();
    const audioPath = String(body.audioPath || "").trim();

    // If user pasted or uploaded source content, commit it into jobs/<jobId>/
    if (body.sourceContent && typeof body.sourceContent === "string") {
      const extMap = { html: "index.html", lottie: "animation.json", manim: "scene.py", hyperframes: "index.html" };
      const fileName = String(body.fileName || extMap[engine] || "index.html").replace(/[^a-zA-Z0-9._-]/g, "_");
      entryPath = `jobs/${jobId}/${fileName}`;
      const b64 = Buffer.from(body.sourceContent, "utf8").toString("base64");
      await putRepoFile(entryPath, b64, `Submit ${engine} motion ${jobId}`, branch);
    }

    if (!entryPath) {
      entryPath = engine === "remotion" ? "src/index.ts" : engine === "manim" ? "scene.py" : "index.html";
    }

    // Dispatch the universal 15-job workflow
    const workflowFile = String(body.workflowFile || "motion-render.yml").replace(/^.*\//, "");
    await ghFetch(`/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: branch,
        inputs: {
          job_id: jobId,
          engine,
          entry: entryPath,
          composition,
          width: String(width),
          height: String(height),
          fps: String(fps),
          total_frames: String(totalFrames),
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
      engine,
      entryPath,
      jobs,
      totalFrames,
      message: `Render ${jobId} dikirim ke GitHub Actions (${jobs} job paralel).`
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "Gagal memicu render." });
  }
};
