import { readdir, readFile, stat, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const target = path.resolve(root, process.argv[2] || ".next");
const destination = process.argv[3];
async function files(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const result = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await files(full));
    else if (entry.isFile()) result.push(full);
  }
  return result;
}
const normalize = value => path.relative(root, value).split(path.sep).join("/");
const buildFiles = await files(target);
if (!buildFiles.length) throw new Error("Build output not found; run a build first.");
const sizes = new Map();
async function size(file) {
  if (!sizes.has(file)) {
    try { sizes.set(file, (await stat(file)).size); }
    catch (error) { if (error.code !== "ENOENT") throw error; sizes.set(file, null); }
  }
  return sizes.get(file);
}
const totals = { bytes: 0, cacheBytes: 0, nonCacheBytes: 0, developmentBytes: 0, productionArtifactBytes: 0 };
for (const file of buildFiles) {
  const bytes = await size(file) || 0;
  totals.bytes += bytes;
  const directory = path.relative(target, file).split(path.sep)[0];
  if (directory === "cache") totals.cacheBytes += bytes;
  else {
    totals.nonCacheBytes += bytes;
    if (directory === "dev") totals.developmentBytes += bytes;
    else totals.productionArtifactBytes += bytes;
  }
}
const traces = [];
const references = new Map();
const missing = new Set();
const pdfTrace = path.join(target, "server/app/orders/preview-pdf/route.js.nft.json");
const requiredPdfAssets = ["public/fonts/LiberationSans-Regular.ttf", "public/fonts/LiberationSans-Bold.ttf", "public/purchase-order-logo.png"];
let pdfAssetChecks = requiredPdfAssets.map(file => ({ file, traced: false }));
for (const file of buildFiles.filter(file => file.endsWith(".nft.json"))) {
  const trace = JSON.parse(await readFile(file, "utf8"));
  if (file === pdfTrace) {
    const resolvedFiles = new Set((trace.files || []).map(relative => path.resolve(path.dirname(file), relative)));
    pdfAssetChecks = requiredPdfAssets.map(asset => ({ file: asset, traced: resolvedFiles.has(path.resolve(root, asset)) }));
  }
  let bytes = 0;
  let temporaryPrismaBytes = 0;
  for (const relative of new Set(trace.files || [])) {
    const resolved = path.resolve(path.dirname(file), relative);
    const length = await size(resolved);
    if (length === null) { missing.add(normalize(resolved)); continue; }
    bytes += length;
    references.set(resolved, (references.get(resolved) || 0) + 1);
    if (/node_modules\/\.prisma\/client\/[^/]+\.tmp[^/]*$/.test(normalize(resolved))) temporaryPrismaBytes += length;
  }
  traces.push({ trace: normalize(file), bytes, temporaryPrismaBytes });
}
const report = {
  generatedAt: new Date().toISOString(), platform: process.platform,
  warning: "Local uncompressed Next.js traces, NOT Vercel billed Function Storage or deployed function groups. Trace sums include shared files repeatedly.",
  build: totals, traceCount: traces.length,
  uniqueTracedBytes: [...references.keys()].reduce((sum, file) => sum + (sizes.get(file) || 0), 0),
  summedTraceBytes: traces.reduce((sum, item) => sum + item.bytes, 0),
  largestTraces: traces.sort((a,b) => b.bytes-a.bytes).slice(0,15),
  largestSharedFiles: [...references].map(([file,count]) => ({ file: normalize(file), bytes: sizes.get(file), references: count })).sort((a,b)=>b.bytes-a.bytes).slice(0,25),
  unexpectedTracedFiles: [...references.keys()].map(normalize).filter(file=>/^(tmp|output|outputs|docs|\.github)\//.test(file) || /\.test\.[cm]?[jt]sx?$/.test(file)),
  missingFiles: [...missing],
  requiredPdfAssets: pdfAssetChecks,
};
// This is a regression budget for local traces, not a Vercel billing limit.
const traceBudgetBytes = 150 * 1024 * 1024;
report.checks = {
  traceBudgetBytes,
  failures: [
    ...(traces.length ? [] : ["No production trace manifests found."]),
    ...(missing.size ? ["Traced runtime files are missing."] : []),
    ...(report.unexpectedTracedFiles.length ? ["Development or report files entered runtime traces."] : []),
    ...(pdfAssetChecks.some(asset => !asset.traced) ? ["Order preview PDF assets are missing from the production trace."] : []),
    ...(traces.some(item => item.temporaryPrismaBytes > 0) ? ["Temporary Prisma engine copies entered runtime traces."] : []),
    ...(traces.some(item => item.bytes > traceBudgetBytes) ? ["A local uncompressed trace exceeds the 150 MiB regression budget."] : []),
  ],
};
if (destination) {
  await mkdir(path.dirname(path.resolve(destination)), { recursive: true });
  await writeFile(destination, JSON.stringify(report, null, 2) + "\n");
}
console.log(JSON.stringify(report, null, 2));
if (process.argv.includes("--check") && report.checks.failures.length) process.exitCode = 1;
