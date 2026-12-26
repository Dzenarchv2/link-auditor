#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  concurrency: 5,
  timeout: 8000,
  userAgent: 'LinkAuditorCLI/2.0',
  ignorePatterns: [],
  allowPatterns: [],
  format: 'table',
  proxy: null,
};

// Parse CLI arguments
function parseArgs(argv) {
  const args = { targetDir: '.', config: null, format: null, ignore: [] };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--config' && i + 1 < argv.length) {
      args.config = argv[++i];
    } else if (arg === '--format' && i + 1 < argv.length) {
      args.format = argv[++i];
    } else if (arg === '--ignore' && i + 1 < argv.length) {
      args.ignore.push(argv[++i]);
    } else if (!arg.startsWith('--')) {
      args.targetDir = arg;
    }
  }
  return args;
}

// Load config from file
function loadConfig(configPath) {
  const config = { ...DEFAULT_CONFIG };
  const candidates = configPath ? [configPath] : [
    path.join(process.cwd(), 'link-auditor.config.json'),
    path.join(process.cwd(), '.link-auditorrc'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        const raw = fs.readFileSync(file, 'utf-8');
        const parsed = JSON.parse(raw);
        Object.assign(config, parsed);
        break;
      }
    } catch (err) {
      console.warn(`⚠️  Gagal membaca config ${file}: ${err.message}`);
    }
  }
  return config;
}

function getMarkdownFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    if (file === 'node_modules' || file.startsWith('.')) continue;
    const filePath = path.join(dir, file);
    if (fs.statSync(filePath).isDirectory()) {
      getMarkdownFiles(filePath, fileList);
    } else if (file.endsWith('.md')) {
      fileList.push(filePath);
    }
  }
  return fileList;
}

function extractUrls(content) {
  const urlRegex = /https?:\/\/[^\s\)\]"'>]+/g;
  return [...new Set(content.match(urlRegex) || [])];
}

function matchesPattern(url, patterns) {
  return patterns.some((p) => {
    try {
      return new RegExp(p).test(url);
    } catch {
      return url.includes(p);
    }
  });
}

async function checkUrl(url, config) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeout);

  const fetchOptions = {
    method: 'GET',
    redirect: 'follow',
    signal: controller.signal,
    headers: { 'User-Agent': config.userAgent },
  };

  // Proxy support: Node.js fetch (v18+) respects HTTP_PROXY / HTTPS_PROXY env vars.
  // Set them before running if you are behind a corporate or regional proxy.

  try {
    const response = await fetch(url, fetchOptions);
    return {
      url,
      status: response.status,
      ok: response.ok,
      finalUrl: response.url !== url ? response.url : null,
    };
  } catch (err) {
    return { url, status: 'ERROR', ok: false, error: err.message };
  } finally {
    clearTimeout(timeout);
  }
}

// Run tasks with limited concurrency
async function withConcurrency(tasks, concurrency, fn) {
  const results = new Array(tasks.length);
  const executing = [];
  let index = 0;

  const enqueue = () => {
    if (index >= tasks.length) return Promise.resolve();
    const i = index++;
    const p = Promise.resolve()
      .then(() => fn(tasks[i], i))
      .then((result) => {
        results[i] = result;
        executing.splice(executing.indexOf(p), 1);
        return enqueue();
      });
    executing.push(p);
    return p;
  };

  const starters = Array.from(
    { length: Math.min(concurrency, tasks.length) },
    enqueue
  );
  await Promise.all(starters);
  await Promise.all(executing);
  return results;
}

async function run() {
  const args = parseArgs(process.argv);
  const config = loadConfig(args.config);

  // CLI overrides
  if (args.format) config.format = args.format;
  if (args.ignore.length) {
    config.ignorePatterns = [...config.ignorePatterns, ...args.ignore];
  }

  console.log(
    `\n🔍 Memindai file Markdown di: ${path.resolve(args.targetDir)}\n`
  );
  const mdFiles = getMarkdownFiles(args.targetDir);

  if (mdFiles.length === 0) {
    console.log('Tidak ada file .md ditemukan.');
    return;
  }

  // Collect all URLs with file info, applying ignore/allow filters
  const urlTasks = [];
  for (const file of mdFiles) {
    const content = fs.readFileSync(file, 'utf-8');
    const urls = extractUrls(content);
    if (urls.length === 0) continue;
    for (const url of urls) {
      if (config.ignorePatterns.length && matchesPattern(url, config.ignorePatterns)) continue;
      if (config.allowPatterns.length && !matchesPattern(url, config.allowPatterns)) continue;
      urlTasks.push({ file, url });
    }
  }

  if (urlTasks.length === 0) {
    console.log('Tidak ada tautan untuk diperiksa.');
    return;
  }

  console.log(
    `📦 Ditemukan ${urlTasks.length} tautan dari ${mdFiles.length} file Markdown\n`
  );

  const results = await withConcurrency(
    urlTasks,
    config.concurrency,
    async ({ file, url }) => {
      const res = await checkUrl(url, config);
      return { file, url, ...res };
    }
  );

  // Group results by file
  const byFile = {};
  let brokenCount = 0;
  for (const r of results) {
    if (!byFile[r.file]) byFile[r.file] = [];
    byFile[r.file].push(r);
    if (!r.ok) brokenCount++;
  }

  if (config.format === 'json') {
    console.log(
      JSON.stringify(
        {
          summary: {
            totalFiles: mdFiles.length,
            totalUrls: urlTasks.length,
            broken: brokenCount,
          },
          results: Object.entries(byFile).map(([file, urls]) => ({
            file,
            urls,
          })),
        },
        null,
        2
      )
    );
  } else {
    for (const file of mdFiles) {
      const urls = byFile[file];
      if (!urls || urls.length === 0) continue;
      console.log(`📄 File: ${file} (${urls.length} tautan)`);
      for (const r of urls) {
        if (r.ok) {
          const redirectInfo = r.finalUrl
            ? ` ↪ Redirect ke: ${r.finalUrl}`
            : '';
          console.log(`  ✅ [${r.status}] ${r.url}${redirectInfo}`);
        } else {
          console.log(
            `  ❌ [${r.status}] ${r.url} (${
              r.error || 'Tautan bermasalah'
            })`
          );
        }
      }
      console.log('');
    }
  }

  console.log(`✨ Selesai! Total tautan bermasalah: ${brokenCount}`);
  if (brokenCount > 0) process.exit(1);
}

run().catch((err) => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
