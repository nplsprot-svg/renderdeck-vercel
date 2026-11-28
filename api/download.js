const { getEnv } = require("./_gh");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const artifactId = req.query && req.query.artifactId;
  const name = String((req.query && req.query.name) || "motion-render").replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!artifactId) {
    return res.status(400).json({ error: "artifactId wajib diisi." });
  }

  const { token, owner, repo } = getEnv();
  if (!token || !owner || !repo) {
    return res.status(500).json({ error: "Env GitHub belum dikonfigurasi di Vercel." });
  }

  try {
    const ghRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/actions/artifacts/${encodeURIComponent(artifactId)}/zip`,
      {
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": `Bearer ${token}`,
          "User-Agent": "RenderDeck-Vercel/1.0"
        },
        redirect: "manual"
      }
    );

    if (ghRes.status === 302 || ghRes.status === 301) {
      const signedUrl = ghRes.headers.get("location");
      if (signedUrl) {
        // Redirect browser directly to GitHub's short-lived signed blob URL (zero Vercel bandwidth/size limit)
        res.setHeader("Cache-Control", "no-store");
        return res.redirect(302, signedUrl);
      }
    }

    const errText = await ghRes.text();
    res.status(ghRes.status).json({ error: `Gagal mengunduh artifact (${ghRes.status}): ${errText.slice(0, 120)}` });
  } catch (err) {
    res.status(500).json({ error: err.message || "Gagal memproses unduhan." });
  }
};
