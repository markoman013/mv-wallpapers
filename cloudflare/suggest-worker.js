// MV Walls "Suggest changes" service (Cloudflare Worker, free plan).
// The public app POSTs {file, now, want, app}. Each photo gets ONE GitHub issue in markoman013/mv-walls;
// later suggestions for the same photo are added to it as comments. Nothing changes automatically:
// Marko reviews every issue himself. Anonymous: no IP, account or device info is stored or sent on.
//
// Setup (Cloudflare dashboard): Workers & Pages → Create → Hello World → name "mv-walls-suggest" →
// Deploy → Edit code → paste this file → Deploy. Then Settings → Variables and Secrets → add a
// Secret named GITHUB_TOKEN (fine-grained, only mv-walls, Issues: Read and write).

const REPO = "markoman013/mv-walls";
const ID = /^[a-z][a-z0-9-]{0,30}$/;

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return text("MV Walls suggestions: POST only.", 405);
    let s;
    try {
      s = await request.json();
    } catch {
      return text("Bad JSON", 400);
    }
    const file = String(s.file || "");
    const list = (v) => (Array.isArray(v) ? v.map(String).filter((x) => ID.test(x)).slice(0, 15) : []);
    const now = list(s.now), want = list(s.want);
    if (!/^wallpapers\/[a-z0-9-]+\/[^\/\s]{1,200}\.(jpg|jpeg|png|webp)$/i.test(file) || want.length === 0) {
      return text("Not a valid suggestion", 400);
    }
    const add = want.filter((x) => !now.includes(x));
    const remove = now.filter((x) => !want.includes(x));
    if (add.length === 0 && remove.length === 0) return text("Nothing to change", 400);

    const name = file.split("/").pop();
    const lines = [
      `**Photo:** [${name}](https://github.com/${REPO}/blob/main/${encodeURI(file)})`,
      `**Now in:** ${now.join(", ") || "–"}`,
      `**Suggested:** ${want.join(", ")}`,
      add.length ? `**Add:** ${add.join(", ")}` : "",
      remove.length ? `**Remove:** ${remove.join(", ")}` : "",
      `<sub>MV Walls ${String(s.app || "?").slice(0, 12).replace(/[^0-9.]/g, "")} · ${new Date().toISOString().slice(0, 10)}</sub>`,
    ].filter(Boolean).join("\n");

    const gh = (path, init = {}) =>
      fetch(`https://api.github.com${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "mv-walls-suggest",
          "Content-Type": "application/json",
        },
      });

    // One issue per photo: find an open one for this file, else open a new one.
    const title = `Suggestion: ${file}`;
    const q = encodeURIComponent(`repo:${REPO} is:issue is:open in:title "${file}"`);
    const found = await gh(`/search/issues?q=${q}&per_page=5`).then((r) => (r.ok ? r.json() : { items: [] }));
    const open = (found.items || []).find((i) => i.title === title);
    const r = open
      ? await gh(`/repos/${REPO}/issues/${open.number}/comments`, { method: "POST", body: JSON.stringify({ body: lines }) })
      : await gh(`/repos/${REPO}/issues`, { method: "POST", body: JSON.stringify({ title, body: lines, labels: ["suggestion"] }) });
    return r.ok ? text("Thanks!", 200) : text("Could not save the suggestion", 502);
  },
};

const text = (t, status) => new Response(t, { status, headers: { "Content-Type": "text/plain" } });
