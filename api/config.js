const { MAX_RENDER_JOBS, getEnv } = require("./_gh");

module.exports = function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const { token, owner, repo, branch, accessKey } = getEnv();
  res.status(200).json({
    configured: Boolean(token && owner && repo),
    repo: owner && repo ? `${owner}/${repo}` : "",
    branch,
    maxJobs: MAX_RENDER_JOBS,
    requiresKey: Boolean(accessKey)
  });
};
