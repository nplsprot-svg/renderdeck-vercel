const { checkAccess, ghFetch } = require("./_gh");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!checkAccess(req)) {
    return res.status(401).json({ error: "PIN akses salah atau belum diisi." });
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    if (!body.runId) return res.status(400).json({ error: "runId wajib diisi." });
    await ghFetch(`/actions/runs/${encodeURIComponent(body.runId)}/cancel`, { method: "POST" });
    res.status(200).json({ ok: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "Gagal membatalkan run." });
  }
};
