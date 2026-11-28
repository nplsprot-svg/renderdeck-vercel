const { getEnv, checkAccess, putRepoFile } = require("./_gh");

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

    const jobId = String(body.jobId || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const partIndex = Number(body.partIndex);
    const totalParts = Number(body.totalParts);
    const partBase64 = body.partBase64;

    if (!jobId || !Number.isInteger(partIndex) || partIndex < 0 || !Number.isInteger(totalParts) || totalParts < 1 || totalParts > 40) {
      return res.status(400).json({ error: "Parameter chunk upload tidak valid." });
    }
    if (typeof partBase64 !== "string" || !partBase64.length || partBase64.length > 3_600_000) {
      return res.status(413).json({ error: "Ukuran potongan melebihi batas aman (maks. 2 MB per bagian)." });
    }

    const padded = String(partIndex).padStart(3, "0");
    const partPath = `jobs/${jobId}/parts/part-${padded}`;
    await putRepoFile(partPath, partBase64, `Upload ${jobId} part ${partIndex + 1}/${totalParts}`, branch);

    res.status(200).json({
      ok: true,
      jobId,
      partIndex,
      totalParts,
      partPath
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "Gagal mengunggah bagian file." });
  }
};
