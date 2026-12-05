const { execFileSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const repository = "https://github.com/realtysh/realtysh.git";
const generatedSeoFile = /^(?:posts\/[^/]+\.html|sitemap\.xml|rss\.xml)$/;

function git(...args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
}

try {
  const head = git("rev-parse", "HEAD").trim();
  const main = git("ls-remote", "--exit-code", repository, "refs/heads/main").split(/\s+/)[0];
  if (head !== main) throw new Error("The checkout is not current GitHub main.");

  const modified = git("diff", "--name-only", "-z", "HEAD", "--");
  // Firebase Hosting excludes these CLI artifacts from its upload.
  const untracked = git("ls-files", "--others", "--exclude-standard", "-z",
    "--exclude=firebase-debug.log", "--exclude=firebase-debug.*.log", "--exclude=/.firebase/");
  const outsideSeo = (modified + untracked).split("\0").filter((file) => file && !generatedSeoFile.test(file));
  if (outsideSeo.length) throw new Error("The checkout has local changes outside generated SEO files.");

  console.log("Hosting source verified against GitHub main " + head);
} catch (error) {
  console.error("Hosting deployment stopped. " + error.message);
  process.exitCode = 1;
}
