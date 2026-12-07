// 零新增依赖的覆盖率报告：借助 Node 内置 NODE_V8_COVERAGE 采集真实 V8 执行区间，
// 再把区间汇总为逐文件覆盖率（文本 / JSON / HTML 三种报告）。

import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const coverageDir = resolve(root, 'coverage')
const v8Dir = resolve(coverageDir, '.v8')
mkdirSync(v8Dir, { recursive: true })

// 只清理本脚本自己生成的 V8 数据文件，逐文件删除，不做递归目录删除。
for (const name of readdirSync(v8Dir)) {
  if (/^coverage-.*\.json$/.test(name)) {
    rmSync(resolve(v8Dir, name), { force: true })
  }
}

const vitestBin = resolve(root, 'node_modules', 'vitest', 'vitest.mjs')
const run = spawnSync(
  process.execPath,
  [vitestBin, 'run', '--reporter=json', '--outputFile=coverage/vitest-results.json'],
  {
    cwd: root,
    env: { ...process.env, NODE_V8_COVERAGE: v8Dir },
    stdio: 'inherit'
  }
)

let testSummary = null
try {
  const raw = JSON.parse(readFileSync(resolve(coverageDir, 'vitest-results.json'), 'utf8'))
  testSummary = {
    totalTests: raw.numTotalTests,
    passedTests: raw.numPassedTests,
    failedTests: raw.numFailedTests,
    totalSuites: raw.numTotalTestSuites,
    passedSuites: raw.numPassedTestSuites,
    failedSuites: raw.numFailedTestSuites
  }
} catch {
  testSummary = null
}

const files = new Map()

function isSource(filePath) {
  const normalized = filePath.replace(/\\/g, '/')
  return (
    normalized.includes('/src/renderer/') ||
    normalized.includes('/src/shared/')
  ) && !normalized.includes('/__tests__/') && !/\.(test|spec)\./.test(normalized)
}

function localPath(url) {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'file:') return null
    return fileURLToPath(parsed)
  } catch {
    return null
  }
}

for (const name of readdirSync(v8Dir)) {
  if (!/^coverage-.*\.json$/.test(name)) continue
  let data
  try {
    data = JSON.parse(readFileSync(resolve(v8Dir, name), 'utf8'))
  } catch {
    continue
  }
  for (const entry of data.result ?? []) {
    const sourcePath = localPath(entry.url)
    if (!sourcePath || !isSource(sourcePath)) continue
    let text
    try {
      text = readFileSync(sourcePath, 'utf8')
    } catch {
      continue
    }
    const key = relative(root, sourcePath).replace(/\\/g, '/')
    if (!files.has(key)) {
      files.set(key, { text, ranges: [] })
    }
    const record = files.get(key)
    for (const fn of entry.functions ?? []) {
      for (const range of fn.ranges ?? []) {
        const start = Math.max(0, Math.min(range.startOffset, text.length))
        const end = Math.max(start, Math.min(range.endOffset, text.length))
        if (end > start) {
          record.ranges.push({ start, end, count: range.count ?? 0 })
        }
      }
    }
  }
}

// V8 区间是嵌套的：整函数 count>0 会包裹未执行的分支区间。
// 用边界切段后，每段只取最内层区间的 count，避免父区间把未覆盖分支掩盖成 100%。
for (const record of files.values()) {
  record.covered = new Uint8Array(record.text.length)
  record.uncovered = new Uint8Array(record.text.length)
  const boundaries = new Set([0, record.text.length])
  for (const range of record.ranges) {
    boundaries.add(range.start)
    boundaries.add(range.end)
  }
  const points = [...boundaries].sort((a, b) => a - b)
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]
    const end = points[index + 1]
    if (end <= start) continue
    let innermost = null
    for (const range of record.ranges) {
      if (range.start > start || range.end < end) continue
      if (!innermost || range.end - range.start < innermost.end - innermost.start) {
        innermost = range
      }
    }
    if (!innermost) continue
    if (innermost.count > 0) record.covered.fill(1, start, end)
    else record.uncovered.fill(1, start, end)
  }
}

function linesForOffsets(text, flags) {
  const lines = new Set()
  let line = 1
  for (let index = 0; index < text.length; index += 1) {
    if (flags[index]) lines.add(line)
    if (text[index] === '\n') line += 1
  }
  return [...lines].sort((a, b) => a - b)
}

const perFile = []
let totalCovered = 0
let totalBytes = 0
for (const [name, record] of [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  let covered = 0
  let uncovered = 0
  for (let index = 0; index < record.covered.length; index += 1) {
    if (record.covered[index]) covered += 1
    else if (record.uncovered[index]) uncovered += 1
  }
  const bytes = covered + uncovered
  if (bytes === 0) continue
  totalCovered += covered
  totalBytes += bytes
  perFile.push({
    file: name,
    coveredBytes: covered,
    totalBytes: bytes,
    percent: Number(((covered / bytes) * 100).toFixed(2)),
    uncoveredLines: linesForOffsets(record.text, record.uncovered).slice(0, 40)
  })
}

const overall = totalBytes === 0 ? 0 : Number(((totalCovered / totalBytes) * 100).toFixed(2))
const summary = {
  generatedAt: new Date().toISOString(),
  provider: 'node:v8 (no extra npm dependency)',
  tests: testSummary,
  overallPercent: overall,
  coveredBytes: totalCovered,
  totalBytes,
  files: perFile,
  note: '百分比基于 V8 实际执行的字节区间；未覆盖行由未被任何已执行区间包裹的零计数区间反推。'
}

writeFileSync(resolve(coverageDir, 'coverage-summary.json'), JSON.stringify(summary, null, 2), 'utf8')

const textLines = [
  '前端覆盖率报告（V8 区间，零新增依赖）',
  `总体: ${overall}% (${totalCovered}/${totalBytes} bytes)`,
  '',
  '文件'.padEnd(58) + '覆盖率'.padStart(9) + '  已覆盖/总字节',
  ...perFile.map((item) => item.file.padEnd(58) + `${item.percent}%`.padStart(9) + `  ${item.coveredBytes}/${item.totalBytes}`),
  '',
  '未覆盖行（前 40 行/文件）:',
  ...perFile.map((item) => `- ${item.file}: ${item.uncoveredLines.length ? item.uncoveredLines.join(', ') : '无'}`)
]
const textReport = textLines.join('\n') + '\n'
writeFileSync(resolve(coverageDir, 'coverage.txt'), textReport, 'utf8')

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'
})[char])
const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>moli-min 前端覆盖率</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#222}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f6f6f6}.good{color:#0a7a35}.bad{color:#b42318}</style></head><body>
<h1>moli-min 前端覆盖率</h1><p>总体 <strong>${overall}%</strong> · ${totalCovered}/${totalBytes} bytes · 生成于 ${summary.generatedAt}</p>
<table><thead><tr><th>文件</th><th>覆盖率</th><th>已覆盖/总字节</th><th>未覆盖行（前 40）</th></tr></thead><tbody>
${perFile.map((item) => `<tr><td>${escapeHtml(item.file)}</td><td class="${item.percent >= 70 ? 'good' : 'bad'}">${item.percent}%</td><td>${item.coveredBytes}/${item.totalBytes}</td><td>${escapeHtml(item.uncoveredLines.join(', ') || '无')}</td></tr>`).join('\n')}
</tbody></table><p>${escapeHtml(summary.note)}</p></body></html>`
writeFileSync(resolve(coverageDir, 'index.html'), html, 'utf8')

process.stdout.write(textReport)
if (run.status !== 0) process.exit(run.status ?? 1)
