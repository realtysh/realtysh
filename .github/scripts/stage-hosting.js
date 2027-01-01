// Stage the public site from an explicit allowlist. Never deploy from the checkout root.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const root = fs.realpathSync(path.resolve(__dirname, "../.."));
const cache = path.join(root, ".firebase");
const target = path.join(cache, "hosting-public");
const rootFiles = [
  "index.html",
  "post.html",
  "news.html",
  "favicon.png",
  "hyunjin-logo.png",
  "styles.css",
  "posts.css",
  "news.css",
  "consultation.css",
  "firebase-config.js",
  "script.js",
  "post.js",
  "news.js",
  "notice.js",
  "naver-import.js",
  "naver-listings.json",
  "listing-privacy.js",
  "listing-premium.js",
  "visit-analytics.js",
  "market-map.js",
  "apartments.html",
  "complexes-v1.json",
  "complexes-v2.json",
  ...Array.from({length:10},(_,i)=>"apt-history-"+i+".json"),
  "channel-chat.js",
  "robots.txt",
  "sitemap.xml",
  "rss.xml",
  "naver67821871de9a89c332917067e316e832.html",
  "google406b1ef14534d6cc.html",
  "remote.html"
];

function directoryAt(name, create = false) {
  if (create && !fs.existsSync(name)) fs.mkdirSync(name);
  const info = fs.lstatSync(name);
  if (!info.isDirectory() || info.isSymbolicLink() || fs.realpathSync(name) !== name) {
    throw new Error("Expected a local directory: " + path.relative(root, name));
  }
}
function regularFile(name) {
  const info = fs.lstatSync(name);
  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error("Expected a regular file: " + path.relative(root, name));
  }
}

function stage() {
  const posts = path.join(root, "posts");
  directoryAt(posts);
  const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  const postNames = [...new Set([...sitemap.matchAll(/<loc>https:\/\/realtysh\.com\/posts\/([A-Za-z0-9_-]+\.html)<\/loc>/g)]
    .map((item) => item[1]))];
  const marker = fs.existsSync(path.join(root,"seo-build.json")) ? ["seo-build.json"] : [];
  const names = [...rootFiles, ...marker, ...postNames.map((name) => "posts/" + name)];
  for (const name of names) regularFile(path.join(root, name));
  if (!postNames.length) throw new Error("No generated public listing pages.");
  directoryAt(cache, true);
  if (fs.existsSync(target)) {
    directoryAt(target);
    fs.rmSync(target, { recursive: true });
  }
  fs.mkdirSync(target);
  fs.mkdirSync(path.join(target, "posts"));
  for (const name of names) fs.copyFileSync(path.join(root, name), path.join(target, name), fs.constants.COPYFILE_EXCL);
  // Keep the development page intact. Publish only the approved RustDesk support flow.
  const customerPage = path.join(target, "remote.html");
  const html = fs.readFileSync(customerPage, "utf8")
    .replace(/<!-- =+ TELEPC Agent [^>]*-->\s*<section class="remote-card telepc-card"[^>]*>[\s\S]*?<\/section>/i, "");
  if (/telepc/i.test(html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")) ||
      !html.includes('href="https://github.com/rustdesk/rustdesk/releases/latest"') ||
      names.some(name => /telepc/i.test(name))) {
    throw new Error("Unexpected remote support release. Check the approved public downloads.");
  }
  fs.writeFileSync(customerPage, html);
  console.log("Prepared " + names.length + " allowlisted Hosting files.");
}

stage();
const news = require('./news-seo');
news.readNews().then(rows => news.build(target,rows)).catch(err => {
  console.error(err);
  process.exitCode=1;
});
