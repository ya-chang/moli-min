// 同步三个版本源：tauri.conf.json / package.json / src-tauri/Cargo.toml
// 用法：
//   node tmp/bump-version.js <tauri.conf.json> <package.json> [patch|minor|major|X.Y.Z] [Cargo.toml]
// 第三个参数既可以是递增关键字，也可以是显式版本号（直接设置）。
// Cargo.toml 路径可省略，默认取 tauri.conf.json 同目录下的 Cargo.toml。
const fs = require('fs')
const path = require('path')

const confPath = process.argv[2]
const pkgPath = process.argv[3]
const instruction = process.argv[4] || 'patch'
const cargoPath = process.argv[5] || path.join(path.dirname(confPath), 'Cargo.toml')

if (!confPath || !pkgPath) {
  console.error('usage: node bump-version.js <tauri.conf.json> <package.json> [patch|minor|major|X.Y.Z] [Cargo.toml]')
  process.exit(1)
}

const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'))
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))

const raw = conf.version || pkg.version || '0.0.0'
const parts = raw.split('.').map((n) => parseInt(n, 10))
while (parts.length < 3) parts.push(0)

let next
if (/^\d+\.\d+\.\d+$/.test(instruction)) {
  next = instruction
} else if (instruction === 'major') {
  next = `${parts[0] + 1}.0.0`
} else if (instruction === 'minor') {
  next = `${parts[0]}.${parts[1] + 1}.0`
} else if (instruction === 'patch') {
  next = `${parts[0]}.${parts[1]}.${parts[2] + 1}`
} else {
  console.error(`unknown instruction: ${instruction}`)
  process.exit(1)
}

conf.version = next
pkg.version = next

// JSON 保留 2 空格缩进与末尾换行
fs.writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n', 'utf8')
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')

// Cargo.toml 只改 [package] 段的第一处 version = "..."
let cargoNote = 'skipped (not found)'
if (fs.existsSync(cargoPath)) {
  const cargo = fs.readFileSync(cargoPath, 'utf8')
  const updated = cargo.replace(/^version\s*=\s*"[^"]+"/m, `version = "${next}"`)
  if (updated === cargo) {
    console.error(`no [package] version field found in ${cargoPath}`)
    process.exit(1)
  }
  fs.writeFileSync(cargoPath, updated, 'utf8')
  cargoNote = 'updated'
}

// 只向 stdout 输出纯版本号，供 release.bat 的 for /f 解析；说明走 stderr。
process.stderr.write(`${next}: conf/package/Cargo.toml ${cargoNote}\n`)
process.stdout.write(next)
