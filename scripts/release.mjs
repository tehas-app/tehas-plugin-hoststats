// Puts a release package on the code host's release for its tag, as
// release.yml's last step (tehas-standard v3, plugin standard §3a). Runs in
// CI only, never in the plugin or the operator: it needs GITHUB_TOKEN with
// contents: write, GITHUB_REPOSITORY and GITHUB_API_URL, as Actions sets them.
//
//   node scripts/release.mjs <tag> <package>
//
// It makes the release when the tag has none (its notes the tag's message,
// a prerelease for a version with a `-` part), then attaches the package. A
// package already on the release is never replaced: hosts approve a digest,
// so a second upload under one name is refused, not overwritten.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [tag, file] = process.argv.slice(2);
const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repo, GITHUB_API_URL: api = "https://api.github.com" } = process.env;
if (!tag || !file || process.argv.length !== 4) {
  console.error("usage: node scripts/release.mjs <tag> <package>");
  process.exit(64);
}
if (!token || !repo) {
  console.error("release: GITHUB_TOKEN and GITHUB_REPOSITORY must be set");
  process.exit(1);
}
const headers = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };

async function call(url, init = {}) {
  const r = await fetch(url, { ...init, headers: { ...headers, ...init.headers } });
  const body = await r.text();
  return { status: r.status, json: body ? JSON.parse(body) : null };
}

const found = await call(`${api}/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`);
let release = found.status === 200 ? found.json : null;
if (!release) {
  const notes = execFileSync("git", ["tag", "-l", "--format=%(contents)", tag], { encoding: "utf8" }).trim();
  const made = await call(`${api}/repos/${repo}/releases`, {
    method: "POST",
    body: JSON.stringify({ tag_name: tag, name: tag, body: notes, prerelease: tag.includes("-") }),
  });
  if (made.status !== 201) throw new Error(`release: making the release for ${tag} failed: ${made.status} ${JSON.stringify(made.json)}`);
  release = made.json;
}
const name = path.basename(file);
if (release.assets.some((a) => a.name === name)) {
  console.error(`release: ${tag} already has ${name}; a package is never replaced`);
  process.exit(1);
}
const upload = `${release.upload_url.replace(/\{.*\}$/, "")}?name=${encodeURIComponent(name)}`;
const sent = await call(upload, { method: "POST", headers: { "content-type": "application/gzip" }, body: fs.readFileSync(file) });
if (sent.status !== 201) throw new Error(`release: uploading ${name} failed: ${sent.status} ${JSON.stringify(sent.json)}`);
console.log(`release: ${tag}: ${name} attached, ${sent.json.browser_download_url}`);
