#!/usr/bin/env node
// Publishes blog posts that were added to main: sets `draft: false` and
// `publishDate` to the given date (default: today in UTC).
//
// Usage: node scripts/publish-new-posts.mjs [--date YYYY-MM-DD] <file>...
// Prints the files it changed, one per line.

import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
let date = new Date().toISOString().slice(0, 10);
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--date") {
    date = args[++i];
  } else {
    files.push(args[i]);
  }
}

if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  console.error(`Invalid --date: ${date}`);
  process.exit(1);
}

for (const file of files) {
  if (!/\.mdx?$/.test(file)) continue;
  const text = readFileSync(file, "utf8");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    console.error(`No frontmatter in ${file}, skipping`);
    continue;
  }

  let frontmatter = match[1];
  if (/^publishDate:.*$/m.test(frontmatter)) {
    frontmatter = frontmatter.replace(/^publishDate:.*$/m, `publishDate: ${date}`);
  } else {
    frontmatter += `\npublishDate: ${date}`;
  }
  if (/^draft:.*$/m.test(frontmatter)) {
    frontmatter = frontmatter.replace(/^draft:.*$/m, "draft: false");
  } else {
    frontmatter += "\ndraft: false";
  }

  const updated = text.replace(match[1], () => frontmatter);
  if (updated !== text) {
    writeFileSync(file, updated);
    console.log(file);
  }
}
