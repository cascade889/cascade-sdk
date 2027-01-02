// Builds the site's pages from ../docs, so the Markdown in docs/ is the only copy to edit.
// docs/SUMMARY.md decides the sidebar. Output goes to src/content/docs and src/sidebar.json.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { base, repository } from "../site.mjs";

const guide = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docs = resolve(guide, "../docs");
const out = join(guide, "src/content/docs");

const slugOf = (path) => (path === "README.md" ? "index" : path.replace(/\.md$/, ""));
const urlOf = (path) => (path === "README.md" ? `${base}/` : `${base}/${path.replace(/\.md$/, "").toLowerCase()}/`);

/** Read SUMMARY.md: "## Group" headings and "* [Label](page.md)" entries. */
const sidebar = [{ label: "Start", items: [] }];
const pages = [];
for (const line of readFileSync(join(docs, "SUMMARY.md"), "utf8").split("\n")) {
  const group = line.match(/^## (.+)$/);
  if (group) sidebar.push({ label: group[1], items: [] });
  const entry = line.match(/^\* \[(.+)\]\((.+\.md)\)$/);
  if (entry) {
    const [, label, path] = entry;
    if (!existsSync(join(docs, path))) throw new Error(`SUMMARY.md lists ${path}, which does not exist`);
    pages.push(path);
    sidebar.at(-1).items.push({ label, slug: slugOf(path).toLowerCase() });
  }
}

/** Point links between docs at site pages, and links to other repository files at GitHub. */
function rewriteLinks(markdown, from) {
  return markdown.replace(/(\]\()([^)\s]+)(\))/g, (whole, open, target, close) => {
    if (/^(https?:|mailto:|#)/.test(target)) return whole;
    const [path, anchor] = target.split("#");
    const resolved = posix.normalize(posix.join(posix.dirname(from), path));
    const suffix = anchor ? `#${anchor}` : "";
    if (pages.includes(resolved)) return `${open}${urlOf(resolved)}${suffix}${close}`;
    const inRepository = posix.normalize(posix.join("docs", resolved));
    if (!existsSync(resolve(guide, "..", inRepository))) throw new Error(`${from} links to missing ${target}`);
    return `${open}${repository}/blob/main/${inRepository}${suffix}${close}`;
  });
}

/** Apply `change` to everything outside fenced code blocks. */
const outsideCode = (markdown, change) =>
  markdown.split(/(^```[\s\S]*?^```)/m).map((part, i) => (i % 2 ? part : change(part))).join("");

rmSync(out, { recursive: true, force: true });
for (const path of pages) {
  const source = readFileSync(join(docs, path), "utf8");
  const heading = source.match(/^# (.+)\n/m);
  if (!heading) throw new Error(`${path} has no "# " title`);
  const body = outsideCode(source.replace(heading[0], ""), (text) => rewriteLinks(text, path));
  const plain = body.split("\n\n").map((p) => p.trim()).find((p) => /^[A-Z`[]/.test(p)) ?? heading[1];
  const text = plain.replace(/\]\([^)]*\)/g, "").replace(/[[\]`*]/g, "").replace(/\s+/g, " ");
  const description = text.length <= 160 ? text : `${text.slice(0, 157).replace(/\s\S*$/, "")}...`;
  const frontmatter = [
    "---",
    `title: ${JSON.stringify(heading[1].replace(/`/g, ""))}`,
    `description: ${JSON.stringify(description)}`,
    `editUrl: ${repository}/edit/main/docs/${path}`,
    "---",
    "",
  ].join("\n");
  const target = join(out, `${slugOf(path).toLowerCase()}.md`);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, frontmatter + body);
}
if (existsSync(join(docs, "assets"))) cpSync(join(docs, "assets"), join(guide, "public/assets"), { recursive: true });
writeFileSync(join(guide, "src/sidebar.json"), `${JSON.stringify(sidebar, null, 2)}\n`);
console.log(`synced ${pages.length} pages`);
