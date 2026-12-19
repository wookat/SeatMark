/**
 * 将构建产出的全部可索引 URL 通过 IndexNow 推送至 Bing / ChatGPT Search / Copilot / DuckDuckGo / Yandex。
 * 用法：node app/scripts/submit-indexnow.mjs [--dry-run]
 * 前提：已执行 npm run build 生成 app/dist/sitemap.xml，且线上可访问 keyLocation 文件。
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const HOST = 'www.seatmark.cn'
const KEY = 'f04fd03b147f6e5178d97e8e20770a6d'
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const dryRun = process.argv.includes('--dry-run')

const sitemapPath = join(root, 'dist', 'sitemap.xml')
const xml = readFileSync(sitemapPath, 'utf-8')
const urlList = [...xml.matchAll(/<loc>(https:\/\/www\.seatmark\.cn[^<]*)<\/loc>/g)].map((m) => m[1])

if (!urlList.length) {
  console.error('No URLs found in', sitemapPath)
  process.exit(1)
}

console.log(`IndexNow prepared ${urlList.length} URLs for ${HOST} (keyLocation: ${KEY_LOCATION})`)

if (dryRun) {
  console.log('Dry run — sample URLs:', urlList.slice(0, 8))
  process.exit(0)
}

const payload = {
  host: HOST,
  key: KEY,
  keyLocation: KEY_LOCATION,
  urlList,
}

const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
})

const body = await res.text()
console.log(`IndexNow response: HTTP ${res.status} ${res.statusText}${body ? ` — ${body}` : ''}`)
if (!res.ok) {
  process.exit(1)
}
