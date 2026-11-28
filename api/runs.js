const { ghFetch } = require("./_gh");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const runId = req.query && req.query.runId;
    if (runId) {
      const [jobsData, artsData] = await Promise.all([
        ghFetch(`/actions/runs/${encodeURIComponent(runId)}/jobs?per_page=100`),
        ghFetch(`/actions/runs/${encodeURIComponent(runId)}/artifacts?per_page=100`)
      ]);
      return res.status(200).json({
        jobs: (jobsData && jobsData.jobs) || [],
        artifacts: (artsData && artsData.artifacts) || []
      });
    }

    const runsData = await ghFetch("/actions/runs?per_page=12");
    res.status(200).json({
      runs: (runsData && runsData.workflow_runs) || []
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || "Gagal memuat status run." });
  }
};
