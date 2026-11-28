const MAX_RENDER_JOBS = 15;

function getEnv() {
  const token = process.env.GITHUB_TOKEN || "";
  const owner = process.env.GITHUB_OWNER || "";
  const repo = process.env.GITHUB_REPO || "";
  const branch = process.env.GITHUB_BRANCH || "main";
  const accessKey = process.env.RENDER_ACCESS_KEY || "";
  return { token, owner, repo, branch, accessKey };
}

function checkAccess(req) {
  const { accessKey } = getEnv();
  if (!accessKey) return true;
  const provided = req.headers["x-access-key"] || (req.query && req.query.key) || "";
  return provided === accessKey;
}

async function ghFetch(path, options = {}) {
  const { token, owner, repo } = getEnv();
  if (!token || !owner || !repo) {
    const err = new Error("Environment variables GITHUB_TOKEN, GITHUB_OWNER, dan GITHUB_REPO belum lengkap di Vercel.");
    err.status = 500;
    throw err;
  }
  const url = `https://api.github.com/repos/${owner}/${repo}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${token}`,
      "User-Agent": "RenderDeck-Vercel/1.0",
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_e) { data = null; }
  if (!res.ok) {
    const err = new Error((data && data.message) || `GitHub API error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function putRepoFile(filePath, contentBase64, message, branch) {
  let sha;
  try {
    const existing = await ghFetch(`/contents/${filePath}?ref=${encodeURIComponent(branch)}`);
    if (existing && existing.sha) sha = existing.sha;
  } catch (err) {
    if (err.status !== 404) throw err;
  }
  const body = { message, content: contentBase64, branch };
  if (sha) body.sha = sha;
  return ghFetch(`/contents/${filePath}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}

module.exports = { MAX_RENDER_JOBS, getEnv, checkAccess, ghFetch, putRepoFile };
