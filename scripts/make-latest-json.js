// 生成 Tauri updater 静态清单 latest.json。
// 用法：node make-latest-json.js <tauri.conf.json> <归档目录> <版本> [基础URL]
// 基础URL 缺省为占位符 __BASE_URL__，部署时替换为实际 HTTPS 目录地址。

const fs = require('fs')
const path = require('path')

const confPath = process.argv[2]
const deskDir = process.argv[3]
const version = process.argv[4]
const baseUrl = process.argv[5] || '__BASE_URL__'

const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'))
const bundleName = `Moli Min_${version}_x64-setup.exe`
const sigPath = path.join(deskDir, `Moli-Setup-${version}.exe.sig`)

if (!fs.existsSync(sigPath)) {
  console.error('找不到签名文件：' + sigPath)
  process.exit(1)
}

const signature = fs.readFileSync(sigPath, 'utf8').trim()
const fileName = `Moli-Setup-${version}.exe`

const latest = {
  version,
  notes: `Moli Min ${version} 更新`,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': {
      signature,
      url: `${baseUrl.replace(/\/$/, '')}/${fileName}`
    }
  }
}

const outPath = path.join(deskDir, 'latest.json')
fs.writeFileSync(outPath, JSON.stringify(latest, null, 2) + '\n', 'utf8')
console.log(outPath)
