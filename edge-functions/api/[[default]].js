/**
 * SeatMark 账号体系 API（EdgeOne Pages Edge Function，catch-all 路由）
 *
 * 覆盖 /api/* 中未被具体文件（ai-design.js / feedback.js）命中的所有路径：
 *   POST /api/auth/code          发送邮箱验证码（限频）
 *   POST /api/auth/verify        校验验证码，签发 httpOnly JWT 会话
 *   POST /api/auth/register      邮箱+密码注册（已有验证码账号未设密码时可补设），签发会话
 *   POST /api/auth/login         邮箱+密码登录（连续失败限流），签发会话
 *   GET  /api/auth/captcha       表单验证码（图片字符+签名令牌），注册/登录/重置密码需携带
 *   POST /api/auth/reset-code    找回密码：向邮箱发送重置验证码（防枚举）
 *   POST /api/auth/reset-password 找回密码：验重置码+设新密码，成功即登录
 *   GET  /api/auth/me            当前登录用户（含配额/分享状态）
 *   POST /api/auth/logout        退出登录
 *   GET  /api/account/templates  拉取云端模板
 *   PUT  /api/account/templates  上传（覆盖）云端模板
 *   GET  /api/quota              当前配额状态（登录用户）
 *   POST /api/quota/consume      消耗一次无水印导出配额（登录用户，服务端计数）
 *   GET  /api/share/mine         我的分享码与裂变进度
 *   POST /api/share/visit        分享链接访问上报（IP+日去重，为分享者赠送次数）
 *   POST /api/analytics/pv       访客统计上报（IP+日去重，按国家/一级页面计数，自建口径不受拦截影响）
 *   POST /api/share/tpl          模板短码寄存（微信扫码短链，内容寻址）
 *   GET  /api/share/tpl          按短码取回模板负载
 *   POST /api/redeem             兑换码开通会员（登录用户，IP 限频防枚举）
 *   POST /api/pay/order          支付下单（登录用户）：返回 page.pay 收银台表单
 *   GET  /api/pay/order          订单状态查询；refresh=1 时用交易查询补偿漏通知
 *   POST /api/pay/notify         支付宝异步通知：验签+归属/金额/卖家校验+幂等发放
 *   POST /api/admin/codes        批量生成兑换码（管理员，供卡网售卖）
 *   GET  /api/admin/codes        兑换码批次列表与核销进度
 *   GET  /api/admin/orders       支付订单列表（管理员）
 *   POST /api/admin/pay/close    关闭未支付订单（管理员，先调网关再落状态）
 *   POST /api/admin/pay/refund   退款（管理员，out_request_no 重试幂等）
 *   GET  /api/admin/pay/refund   退款查询（管理员，回填 pending 退款记录）
 *   POST /api/team/reserve       团队版预订登记
 *   GET  /api/announcement       公告（公开；附 authService: ok | auth_secret_missing）
 *   GET  /api/admin/health       环境健康检查（KV/邮件/AUTH_SECRET 配置状态）
 *   GET  /api/admin/overview     管理端总览（用户数/增长/模板同步/配额/裂变/预订）
 *   GET  /api/admin/users        用户列表
 *   GET  /api/admin/feedback     反馈列表（KV 存档，见 feedback.js）
 *   GET  /api/admin/reservations 团队版意向名单
 *   GET  /api/admin/announcement 公告读取（管理员）
 *   PUT  /api/admin/announcement 公告配置（管理员）
 *
 * 环境变量（EdgeOne Pages 控制台配置）：
 * - AUTH_SECRET      JWT 签名密钥（必配；生产未配置时除公告/健康检查外全部 503 auth_secret_missing，
 *                    仅 SEATMARK_ALLOW_MEMORY_STORAGE=1 的本地 dev/测试环境回退开发默认值）
 * - ADMIN_EMAILS     管理员邮箱白名单，逗号分隔（未配置则管理端全部 403）
 * - TENCENT_SES_SECRET_ID    腾讯云 SES SecretId（配置后优先走腾讯云 SES 发送验证码）
 * - TENCENT_SES_SECRET_KEY   腾讯云 SES SecretKey
 * - TENCENT_SES_REGION       腾讯云 SES 地域（默认 ap-hongkong；SES API 服务地域）
 * - TENCENT_SES_TEMPLATE_ID  腾讯云 SES 模板 ID（可选；配置后用模板发送，变量 {code}/{ttl}）
 * - RESEND_API_KEY   Resend 邮件发送密钥（腾讯云未配置时的备用通道；都未配置时仅本地开发环境以 devCode 形式返回验证码）
 * - MAIL_FROM        发件地址（默认 SeatMark <noreply@seatmark.cn>）
 * - ALIPAY_APP_ID        支付宝应用 app_id（未配置则支付路由 503 pay_not_configured）
 * - ALIPAY_PRIVATE_KEY   应用私钥（PKCS#8/PKCS#1 均可，仅环境变量注入，禁止入库/入库日志）
 * - ALIPAY_PUBLIC_KEY    支付宝公钥（用于验签异步通知与网关响应）
 * - ALIPAY_GATEWAY       网关地址（默认生产 openapi.alipay.com；沙箱 https://openapi-sandbox.dl.alipaydev.com/gateway.do）
 * - ALIPAY_NOTIFY_URL    异步通知地址（可选；须公网可达 HTTPS，缺省下单表单不带 notify_url）
 * - ALIPAY_RETURN_URL    同步回跳地址（缺省 <origin>/pay/result）
 * - ALIPAY_SELLER_ID     收款方支付宝 PID（可选；配置后异步通知强制校验 seller_id）
 * - ALIPAY_SELLER_EMAIL  收款方支付宝账号（可选；配置后异步通知强制校验 seller_email）
 *
 * 存储三级后备（见 _storage.js）：
 * - KV 绑定（变量名 seatmark_kv）优先；
 * - 未绑定时降级 EdgeOne Pages Blob（@edgeone/pages-blob，自动创建、持久化、强一致读）；
 * - 两者皆不可用时降级进程内存（数据不持久，仅本地联调）。
 *   内存降级下涉及持久化写入的路由（验证码/注册/登录/配额扣减/兑换/分享计次/限流计数）
 *   一律 fail closed 返回 503 {error:'storage_unavailable'}，仅 SEATMARK_ALLOW_MEMORY_STORAGE=1
 *   （本地 dev 中间件 / Vitest）时放行；只读端点不受影响。
 * 云端模板（tpl:）体积大，Blob 可用时优先存 Blob，读取兼容 KV 存量数据。
 */

import { getStorage, listAllKeys, probeBlob } from './_storage.js'
import { withSecurityHeaders } from './_security.js'
import { json, clientIp, clientIpSource, sha256Hex } from './_http.js'
import { randomId, randomInt, randomDigits, randomToken, randomToken36 } from './_random.js'
import { SEATMARK_REV, REV_HEADER_NAME } from './_rev.js'
import {
  loadAlipayConfig,
  alipayExec,
  pagePayFormHtml,
  verifyAlipayNotify,
  normalizeAmount,
  AlipayConfigError,
  AlipayApiError,
} from './_alipay.js'

/**
 * 受控并发 map：每批最多 limit 个元素 Promise.all，批与批之间串行；结果顺序与 items 一致。
 * 用于 KV 逐键读取类聚合，避免全量并发打爆存储也避免逐个 await 的线性耗时。
 */
export async function mapConcurrent(items, limit, fn) {
  const size = Math.max(1, Math.floor(limit) || 1)
  const out = []
  for (let i = 0; i < items.length; i += size) {
    const batch = items.slice(i, i + size)
    out.push(...(await Promise.all(batch.map((item, j) => fn(item, i + j)))))
  }
  return out
}

// ---------- 配额与裂变参数（前端 quota.ts 与此保持一致；计数对象为无水印导出，带水印不限次） ----------
const QUOTA_ANON_DAILY = 1
const QUOTA_USER_DAILY = 3
const SHARE_BONUS_PER_VISIT = 1
const SHARE_BONUS_DAILY_CAP = 10

const SESSION_COOKIE = 'sm_session'
const SESSION_TTL_SECONDS = 30 * 24 * 3600
const CODE_TTL_MS = 10 * 60 * 1000
const CODE_RESEND_INTERVAL_MS = 60 * 1000
const CODE_MAX_ATTEMPTS = 5
const CODE_IP_DAILY_LIMIT = 20
/** 每邮箱每日发码上限（登录码 + 重置码合计），防止换 IP 对单一邮箱轰炸 */
const CODE_EMAIL_DAILY_LIMIT = 10
const PASSWORD_MIN_LENGTH = 8
const PASSWORD_MAX_LENGTH = 72
/**
 * EdgeOne 边缘运行时 deriveBits 硬上限 iterations ≤ 100000（实测 100k 通过、110k 起抛
 * Param Invalid 致注册/改密全量 500，登录经 verifyPassword catch 静默误判为密码错误）。
 * verifyPassword 按存储串内迭代数校验，混代哈希兼容；超限存量的用户走邮箱重置自愈。
 */
const PBKDF2_ITERATIONS = 100000
const PBKDF2_EDGE_MAX_ITERATIONS = 100000
/**
 * 登录时账号不存在 / 未设密码也跑一次 PBKDF2，抹平与「密码错误」的时序差（防邮箱枚举）。
 * 固定盐与摘要均为占位常量，不对应任何真实密码。
 */
const DUMMY_PASSWORD_HASH = `pbkdf2$${PBKDF2_ITERATIONS}$QUFBQUFBQUFBQUFBQUFBQQ$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`
const LOGIN_FAIL_LIMIT = 10
const LOGIN_FAIL_WINDOW_MS = 15 * 60 * 1000
const REGISTER_IP_DAILY_LIMIT = 20
const CAPTCHA_TTL_SECONDS = 5 * 60
/** 图片验证码每 IP 日限：正常用户换题几十次已足够，拦截脚本刷图 / 刷 KV 写入 */
export const CAPTCHA_IP_DAILY_LIMIT = 300
/** 分享短码撞码时的最大重试次数，仍冲突则 fail closed 抛错而不覆写他人映射 */
const SHARE_CODE_MAX_ATTEMPTS = 5
const HEX_ALPHABET = '0123456789abcdef'
const TEMPLATES_MAX_BYTES = 512 * 1024
/** 默认请求体上限（仅 /api/account/templates 用 TEMPLATES_MAX_BYTES），超限 413 */
const BODY_MAX_BYTES = 64 * 1024
const SHARE_TPL_IP_DAILY_LIMIT = 60
const RESERVE_IP_DAILY_LIMIT = 5
/**
 * 限频 / 一次性键的过期时长（秒）：日限计数键按日期分桶，跨日即废，48h 后自动清除；
 * 邮件验证码 / 重置码 15 分钟，密码连续失败计数 ≥ 窗口期（读取端仍以记录内的时间戳为准）。
 * Blob / 内存后端由 _storage.js 包装值实现，KV 绑定直接透传 expirationTtl。
 */
const DAILY_KEY_TTL_SECONDS = 48 * 3600
const CODE_KEY_TTL_SECONDS = 15 * 60
const PWFAIL_KEY_TTL_SECONDS = 30 * 60
const dailyTtl = { expirationTtl: DAILY_KEY_TTL_SECONDS }
const codeTtl = { expirationTtl: CODE_KEY_TTL_SECONDS }
/** 模板分享短码 30 天后自动清除，避免 KV 里无限堆积历史模板负载 */
const TPLSHARE_TTL_SECONDS = 30 * 24 * 3600
const tplshareTtl = { expirationTtl: TPLSHARE_TTL_SECONDS }
/** 团队版预订意向存档保留 365 天（销售跟进窗口），到期自动清除，避免 reserve: 前缀无限堆积 */
export const RESERVE_ARCHIVE_TTL_SECONDS = 365 * 24 * 3600
const reserveTtl = { expirationTtl: RESERVE_ARCHIVE_TTL_SECONDS }
/** 访客统计日计数保留 90 天（管理端可回看近三月趋势），到期自动清除 */
const ANA_KEY_TTL_SECONDS = 90 * 24 * 3600
const anaTtl = { expirationTtl: ANA_KEY_TTL_SECONDS }
/**
 * 管理端存档列表只看「最新 N 条」：键名以时间戳开头，字典序即时间序，需用 listAllKeys 翻到尾再取末尾；
 * 翻页到 maxPages 上限仍未完时响应附 truncated: true，管理端据此提示「仅展示最近 N 条」。
 */
const ADMIN_FEEDBACK_LATEST = 100
const ADMIN_RESERVATIONS_LATEST = 200
const ADMIN_LIST_PAGING = { pageLimit: 256, maxPages: 20 }

/** 读取前缀下最新 latest 条存档（新→旧），损坏记录跳过；truncated 见 listAllKeys */
async function readLatestArchive(kv, prefix, latest) {
  const { keys, truncated } = await listAllKeys(kv, prefix, ADMIN_LIST_PAGING)
  const raws = await mapConcurrent(keys.slice(-latest), 8, (name) => kv.get(name))
  const items = []
  for (const raw of raws) {
    if (!raw) continue
    try {
      items.push(JSON.parse(raw))
    } catch {
      // 跳过损坏记录
    }
  }
  items.reverse()
  return { items, truncated }
}

/** readBody 预检超限：由 onRequest 统一转为 413，避免每个路由自行判断 */
class BodyTooLargeError extends Error {
  constructor(headers) {
    super('request body too large')
    this.headers = headers
  }
}

/** 存储降级 memory 时必须 fail closed 的持久化写入路由（path → 受限方法） */
export const MEMORY_UNSAFE_ROUTES = {
  '/api/auth/code': ['POST'],
  '/api/auth/verify': ['POST'],
  '/api/auth/register': ['POST'],
  '/api/auth/login': ['POST'],
  '/api/auth/reset-code': ['POST'],
  '/api/auth/reset-password': ['POST'],
  '/api/account/delete': ['POST'],
  '/api/account/templates': ['PUT'],
  '/api/quota/consume': ['POST'],
  '/api/redeem': ['POST'],
  '/api/share/visit': ['POST'],
  '/api/analytics/pv': ['POST'],
  '/api/share/tpl': ['POST'],
  '/api/team/reserve': ['POST'],
  '/api/pay/order': ['POST'],
  '/api/pay/notify': ['POST'],
  '/api/admin/pay/close': ['POST'],
  '/api/admin/pay/refund': ['POST'],
  '/api/admin/codes': ['POST'],
  '/api/admin/announcement': ['PUT'],
}

function isMemoryUnsafeRoute(path, method) {
  const methods = MEMORY_UNSAFE_ROUTES[path]
  return Boolean(methods && methods.includes(method))
}

/** 不依赖 AUTH_SECRET 的公开只读端点：密钥缺失时仍可响应（仅 GET / HEAD） */
const NO_SECRET_PATHS = new Set(['/api/announcement'])
const NO_SECRET_METHODS = new Set(['GET', 'HEAD'])

/** HEAD 复用 GET 处理：同状态、同头（含 Cache-Control / X-SeatMark-Rev），不返回 body */
function headOf(response) {
  return new Response(null, { status: response.status, headers: response.headers })
}
/** 公告 GET 的缓存策略：浏览器 60s，边缘 300s，过期后 600s 内先用旧值后台刷新 */
export const ANNOUNCEMENT_CACHE_CONTROL = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600'

/** 本地 dev 中间件 / Vitest 显式放行标记：与内存存储放行共用同一开关 */
function isDevAllowed(env) {
  return Boolean(env && env.SEATMARK_ALLOW_MEMORY_STORAGE === '1')
}

function hasAuthSecret(env) {
  return Boolean(env && typeof env.AUTH_SECRET === 'string' && env.AUTH_SECRET.length > 0)
}

// ---------- 会员与兑换码 ----------
const TRIAL_DAYS_REGISTER = 7
const INVITE_BONUS_DAYS = 7
const REDEEM_IP_DAILY_LIMIT = 20
const REDEEM_BATCH_MAX = 200
const REDEEM_DAYS_MAX = 3660
/** 兑换码字符集：去除易混淆字符 0/O/1/I/L */
const REDEEM_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

// ---------- 支付（支付宝 AI 网页应用收款） ----------
/** 在售套餐：金额以元为单位两位小数；天数叠加到 proUntil（与兑换码同一发放逻辑） */
const PAY_PLANS = {
  'pro-30': { amount: '5.90', days: 30, subject: 'SeatMark 专业版（30 天）' },
  'pro-365': { amount: '199.00', days: 365, subject: 'SeatMark 专业版（365 天）' },
  'team-30': { amount: '19.90', days: 30, subject: 'SeatMark 团队版（30 天）' },
}
/** 下单限频：每邮箱每日最多创建订单数 */
const PAY_ORDER_DAILY_LIMIT = 10
/** 订单页主动补偿查询的最小间隔（防轮询打爆网关） */
const PAY_QUERY_MIN_INTERVAL_MS = 10 * 1000

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && EMAIL_RE.test(email)
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

// ---------- JWT（HS256，Web Crypto） ----------
const encoder = new TextEncoder()

function b64url(bytes) {
  let s = ''
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b)
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function b64urlDecode(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4))
  return atob(str.replaceAll('-', '+').replaceAll('_', '/') + pad)
}

async function hmacKey(secret) {
  if (typeof secret !== 'string' || !secret) throw new Error('jwt secret missing')
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

async function signJwt(payload, secret) {
  const header = b64url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })))
  const body = b64url(encoder.encode(JSON.stringify(payload)))
  const key = await hmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(`${header}.${body}`))
  return `${header}.${body}.${b64url(sig)}`
}

async function verifyJwt(token, secret) {
  try {
    const [header, body, sig] = token.split('.')
    if (!header || !body || !sig) return null
    const key = await hmacKey(secret)
    const sigBytes = Uint8Array.from(b64urlDecode(sig), (c) => c.charCodeAt(0))
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      encoder.encode(`${header}.${body}`),
    )
    if (!ok) return null
    const payload = JSON.parse(b64urlDecode(body))
    if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

/**
 * JWT 签名密钥：生产只认 env.AUTH_SECRET；本地 dev / 测试显式放行时才回退开发默认值，
 * 否则返回 null（handleRequest 入口的 fail-closed 门已拦下该分支，这里不再为生产路径提供兼底密钥）
 */
export function getSecret(env) {
  if (hasAuthSecret(env)) return env.AUTH_SECRET
  if (isDevAllowed(env)) return 'seatmark-dev-secret-do-not-use-in-prod'
  return null
}

function parseCookies(request) {
  const raw = request.headers.get('Cookie') || ''
  const out = {}
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=')
    if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim()
  }
  return out
}

/** 会话 JWT：sub = 邮箱，iat 签发秒时间戳（与注销墓碑比对，注销后重新注册的新会话不受影响），exp 30 天 */
async function signSessionToken(email, env) {
  const iat = Math.floor(Date.now() / 1000)
  return signJwt({ sub: email, iat, exp: iat + SESSION_TTL_SECONDS }, getSecret(env))
}

/** 账号注销墓碑键：值为删除时间戳（ms），TTL = 会话 JWT 最长有效期，这期间注销前签发的旧会话一律拒绝 */
export function revokedSessionKey(email) {
  return `sm:revoked:${email}`
}

/** 会话已被墓碑吊销：由 onRequest 统一转为 401 并清 cookie */
class SessionRevokedError extends Error {
  constructor(headers) {
    super('session revoked')
    this.headers = headers
  }
}

/**
 * 解析会话 cookie：签名与有效期校验通过后再查一次注销墓碑，
 * 命中且令牌签发不晚于删除时刻（无 iat 的存量令牌视为早于）→ revoked。
 * 返回 { email, revoked }；匿名 / 无效令牌为 { email: null, revoked: false }。
 */
async function resolveSession(request, env, kv) {
  const token = parseCookies(request)[SESSION_COOKIE]
  if (!token) return { email: null, revoked: false }
  const payload = await verifyJwt(token, getSecret(env))
  if (!payload || typeof payload.sub !== 'string') return { email: null, revoked: false }
  const tombstone = await kv.get(revokedSessionKey(payload.sub))
  if (tombstone !== null && tombstone !== undefined) {
    const deletedAt = Number(tombstone)
    const issuedAt = typeof payload.iat === 'number' ? payload.iat * 1000 : 0
    if (!Number.isFinite(deletedAt) || issuedAt <= deletedAt) return { email: null, revoked: true }
  }
  return { email: payload.sub, revoked: false }
}

async function currentUserEmail(request, env, kv, headers) {
  const session = await resolveSession(request, env, kv)
  if (session.revoked) throw new SessionRevokedError(headers)
  return session.email
}

function sessionCookie(token, maxAge = SESSION_TTL_SECONDS) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
}

function isAdmin(email, env) {
  const list = ((env && env.ADMIN_EMAILS) || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return Boolean(email) && list.includes(email.toLowerCase())
}

// ---------- 密码哈希（PBKDF2-SHA256，Web Crypto） ----------
async function pbkdf2Bits(password, saltBytes, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations },
    keyMaterial,
    256,
  )
  return new Uint8Array(bits)
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const derived = await pbkdf2Bits(password, salt, PBKDF2_ITERATIONS)
  return `pbkdf2$${PBKDF2_ITERATIONS}$${b64url(salt)}$${b64url(derived)}`
}

async function verifyPassword(password, stored) {
  try {
    const [scheme, iterStr, saltB64, hashB64] = String(stored).split('$')
    if (scheme !== 'pbkdf2') return false
    const iterations = Number(iterStr)
    if (!Number.isFinite(iterations) || iterations < 1000) return false
    // 超过边缘运行时上限的存量哈希 deriveBits 必抛 Param Invalid；提前拒绝避免异常，
    // 该用户无法用密码登录，须走邮箱验证码重置密码（重置会写入上限内的新哈希）
    if (iterations > PBKDF2_EDGE_MAX_ITERATIONS) return false
    const salt = Uint8Array.from(b64urlDecode(saltB64), (c) => c.charCodeAt(0))
    const expected = Uint8Array.from(b64urlDecode(hashB64), (c) => c.charCodeAt(0))
    const derived = await pbkdf2Bits(password, salt, iterations)
    if (derived.length !== expected.length) return false
    let diff = 0
    for (let i = 0; i < derived.length; i++) diff |= derived[i] ^ expected[i]
    return diff === 0
  } catch {
    return false
  }
}

function isValidPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= PASSWORD_MIN_LENGTH &&
    password.length <= PASSWORD_MAX_LENGTH
  )
}

// ---------- 用户与配额 ----------
async function getUser(kv, email) {
  const raw = await kv.get(`user:${email}`)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

async function putUser(kv, user) {
  await kv.put(`user:${user.email}`, JSON.stringify(user))
}

async function getCounter(kv, key) {
  const raw = await kv.get(key)
  const n = Number(raw)
  return Number.isFinite(n) ? n : 0
}

/** 访客国家码：EdgeOne 注入 request.eo.geo（文档存在 countryCodeAlpha2 / country / countryCode 等写法，
 *  依次尝试并统一大写）；本地 dev / 缺失 / 非两字母值归 'XX' */
function pvCountryCode(request) {
  const geo = request?.eo?.geo
  const cc = geo?.countryCodeAlpha2 ?? geo?.country ?? geo?.countryCode
  return typeof cc === 'string' && /^[A-Za-z]{2}$/.test(cc) ? cc.toUpperCase() : 'XX'
}

/** 上报路径归一化为一级目录键（基数受控）：'/'→'home'，'/templates/foo'→'templates' */
function pvPageKey(raw) {
  if (typeof raw !== 'string') return 'home'
  const seg = raw.split('?')[0].split('#')[0].split('/').filter(Boolean)[0] || ''
  const clean = seg.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32)
  return clean || 'home'
}

/**
 * 发码限频（/api/auth/code 与 /api/auth/reset-code 共用）：
 * IP 日限 + 每邮箱日限 + 同邮箱 60s 重发间隔。IP 与邮箱超限返回同一 429 响应，
 * 不泄露该邮箱是否已注册；通过时返回 commit()，由调用方在落码前累加两个计数。
 */
async function checkCodeRateLimit(kv, { ip, email, recordKey }) {
  const date = today()
  const ipKey = `rl:ip:${await sha256Hex(ip)}:${date}`
  const emailKey = `rl:code:${await sha256Hex(email)}:${date}`
  const [ipCount, emailCount] = await Promise.all([
    getCounter(kv, ipKey),
    getCounter(kv, emailKey),
  ])
  if (ipCount >= CODE_IP_DAILY_LIMIT || emailCount >= CODE_EMAIL_DAILY_LIMIT) {
    return { limited: 'daily' }
  }
  const existingRaw = await kv.get(recordKey)
  if (existingRaw) {
    try {
      const existing = JSON.parse(existingRaw)
      if (Date.now() - existing.sentAt < CODE_RESEND_INTERVAL_MS) return { limited: 'interval' }
    } catch {
      // 记录损坏则直接覆盖
    }
  }
  return {
    limited: null,
    commit: async () => {
      await Promise.all([
        kv.put(ipKey, String(ipCount + 1), dailyTtl),
        kv.put(emailKey, String(emailCount + 1), dailyTtl),
      ])
    },
  }
}

function codeRateLimitResponse(limited, storageHeader) {
  if (limited === 'interval') {
    return json({ error: '发送太频繁，请稍后再试', code: 'code_resend_too_soon' }, 429, storageHeader)
  }
  return json({ error: '请求过于频繁，请明天再试', code: 'code_daily_limit' }, 429, storageHeader)
}

async function quotaStatus(kv, email, user) {
  const date = today()
  const [used, bonus] = await Promise.all([
    getCounter(kv, `usage:${email}:${date}`),
    getCounter(kv, `bonus:${email}:${date}`),
  ])
  const resolved = user === undefined ? await getUser(kv, email) : user
  // 会员有效期内无水印导出不限次（用大额度表达，前端据 pro.active 展示「不限」）
  if (proStatus(resolved).active) {
    return { date, used, limit: 9999, bonus, remaining: 9999, pro: true }
  }
  const limit = QUOTA_USER_DAILY + Math.min(bonus, SHARE_BONUS_DAILY_CAP)
  return { date, used, limit, bonus, remaining: Math.max(0, limit - used) }
}

/** 会员到期时间顺延：未过期在尾部叠加，已过期从当前时刻起算 */
function grantProDays(user, days) {
  const base = Math.max(Date.now(), Date.parse(user.proUntil || '') || 0)
  user.proUntil = new Date(base + days * 86400000).toISOString()
}

/** 团队版到期时间顺延（独立于 proUntil：AI 月度配额按 team=300/pro=50 区分） */
function grantTeamDays(user, days) {
  const base = Math.max(Date.now(), Date.parse(user.teamUntil || '') || 0)
  user.teamUntil = new Date(base + days * 86400000).toISOString()
}

function proStatus(user) {
  const until = Date.parse(user?.proUntil || '') || 0
  return { active: until > Date.now(), until: until ? new Date(until).toISOString() : null }
}

function teamStatus(user) {
  const until = Date.parse(user?.teamUntil || '') || 0
  return { active: until > Date.now(), until: until ? new Date(until).toISOString() : null }
}

// ---------- 支付订单 ----------
const payOrderKey = (no) => `payorder:${no}`

async function getPayOrder(kv, no) {
  const raw = await kv.get(payOrderKey(no))
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

async function putPayOrder(kv, order) {
  await kv.put(payOrderKey(order.no), JSON.stringify(order))
}

/**
 * 付款成功发放（幂等）：订单已 paid 直接返回 {already:true}；否则标记 paid、
 * 给下单账号叠加专业版天数（与兑换码同一 grantProDays 逻辑）并持久化。
 * 调用方必须先完成验签 + 订单归属/金额校验。
 */
async function markOrderPaid(kv, order, tradeNo, source) {
  if (order.status === 'paid') return { already: true }
  if (order.status === 'refunded' || order.status === 'partial_refund') {
    throw new Error('refunded order cannot be re-paid')
  }
  const user = await getUser(kv, order.email)
  if (!user) throw new Error(`order user missing: ${order.email}`)
  order.status = 'paid'
  order.tradeNo = tradeNo || order.tradeNo || null
  order.paidAt = new Date().toISOString()
  order.paidSource = source
  grantProDays(user, order.days)
  // 团队版订单额外累计 teamUntil（专业版权益经 proUntil 保持覆盖）
  if (String(order.plan || '').startsWith('team-')) grantTeamDays(user, order.days)
  await putUser(kv, user)
  await putPayOrder(kv, order)
  return { already: false, pro: proStatus(user) }
}

function randomRedeemCode() {
  // 拒绝采样的 randomToken 无模偏差（字母表 31 不整除 256）
  const s = randomToken(12, REDEEM_ALPHABET)
  return `SM-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`
}

/** 兑换码存储键：只存哈希，服务端不保留可反推的明文码 */
async function redeemKey(code) {
  return `redeem:${await sha256Hex(`redeem-code:${code}`)}`
}

/** 掉尾展示：仅保留末 4 位便于人工对账 */
function maskRedeemCode(code) {
  return `SM-****-****-${code.slice(-4)}`
}

/** 读兑换码记录：优先哈希键，兼容历史明文键并迁移 */
async function getRedeemRecord(kv, code) {
  const key = await redeemKey(code)
  let raw = await kv.get(key)
  if (!raw) {
    const legacyKey = `redeem:${code}`
    raw = await kv.get(legacyKey)
    if (raw) {
      await kv.put(key, raw)
      await kv.delete(legacyKey).catch(() => {})
    }
  }
  if (!raw) return { key, record: null }
  try {
    return { key, record: JSON.parse(raw) }
  } catch {
    return { key, record: null }
  }
}

/** 配额扣减幂等键（前端 crypto.randomUUID 生成）：小写十六进制与连字符，8~64 位；不合规返回 null */
function normalizeExportId(input) {
  if (typeof input !== 'string') return null
  return /^[0-9a-f-]{8,64}$/.test(input) ? input : null
}

/** 归一化用户输入：容忍大小写/空格/丢失的连字符 */
function normalizeRedeemCode(input) {
  const raw = String(input || '').toUpperCase().replace(/[^0-9A-Z]/g, '')
  if (!/^SM[0-9A-Z]{12}$/.test(raw)) return null
  const body = raw.slice(2)
  return `SM-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`
}

/**
 * 用户的分享短码：已有则直接返回；否则用 CSPRNG 生成 8 位 hex，
 * 落库前读 `share:code:<code>` 确认未被其他邮箱占用，撞码重试有限次，仍冲突则抛错。
 */
export async function shareCodeFor(kv, email, defer) {
  const existing = await kv.get(`share:owner:${email}`)
  if (existing) return existing
  let code = null
  for (let attempt = 0; attempt < SHARE_CODE_MAX_ATTEMPTS; attempt++) {
    const candidate = randomToken(8, HEX_ALPHABET)
    const owner = await kv.get(`share:code:${candidate}`)
    if (!owner || owner === email) {
      code = candidate
      break
    }
  }
  if (!code) throw new Error('share code collision: exhausted retries')
  const write = () =>
    Promise.all([kv.put(`share:owner:${email}`, code), kv.put(`share:code:${code}`, email)])
  if (defer) defer(write)
  else await write()
  return code
}

async function shareStats(kv, email, defer) {
  const code = await shareCodeFor(kv, email, defer)
  const [totalVisits, totalBonus, bonusToday] = await Promise.all([
    getCounter(kv, `sharestat:visits:${code}`),
    getCounter(kv, `sharestat:bonus:${code}`),
    getCounter(kv, `bonus:${email}:${today()}`),
  ])
  return {
    code,
    totalVisits,
    totalBonus,
    bonusToday: Math.min(bonusToday, SHARE_BONUS_DAILY_CAP),
    bonusDailyCap: SHARE_BONUS_DAILY_CAP,
    bonusPerVisit: SHARE_BONUS_PER_VISIT,
  }
}

async function publicUser(kv, email, env, preloadedUser, defer) {
  const user = preloadedUser || (await getUser(kv, email))
  if (!user) return null
  const [quota, share] = await Promise.all([
    quotaStatus(kv, email, user),
    shareStats(kv, email, defer),
  ])
  return {
    email: user.email,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    loginCount: user.loginCount,
    templateCount: user.templateCount || 0,
    templateUpdatedAt: user.templateUpdatedAt || null,
    betaMember: true,
    pro: proStatus(user),
    team: teamStatus(user),
    isAdmin: isAdmin(email, env),
    quota,
    share,
  }
}

// ---------- 腾讯云 TC3-HMAC-SHA256 签名（边缘环境无 SDK，基于 Web Crypto 手写） ----------
async function hmacSha256Raw(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return new Uint8Array(sig)
}

function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * 计算腾讯云 API TC3-HMAC-SHA256 签名，返回 Authorization 头。
 * 规范见 https://cloud.tencent.com/document/api/1288/51889
 * @param {{secretId:string,secretKey:string,service:string,host:string,action:string,payload:string,timestamp:number}} params
 */
export async function tc3Authorization({ secretId, secretKey, service, host, action, payload, timestamp }) {
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10)
  const signedHeaders = 'content-type;host;x-tc-action'
  const hashedPayload = await sha256Hex(payload)
  const canonicalRequest = [
    'POST',
    '/',
    '',
    `content-type:application/json; charset=utf-8\nhost:${host}\nx-tc-action:${action.toLowerCase()}\n`,
    signedHeaders,
    hashedPayload,
  ].join('\n')

  const credentialScope = `${date}/${service}/tc3_request`
  const stringToSign = [
    'TC3-HMAC-SHA256',
    String(timestamp),
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n')

  const secretDate = await hmacSha256Raw(encoder.encode(`TC3${secretKey}`), date)
  const secretService = await hmacSha256Raw(secretDate, service)
  const secretSigning = await hmacSha256Raw(secretService, 'tc3_request')
  const signature = hex(await hmacSha256Raw(secretSigning, stringToSign))

  return `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
}

// ---------- 验证码发送 ----------
const SES_HOST = 'ses.tencentcloudapi.com'
const SES_VERSION = '2020-10-02'

/** 当前生效的邮件通道：tencent-ses / resend / none */
export function mailChannel(env) {
  if (env && env.TENCENT_SES_SECRET_ID && env.TENCENT_SES_SECRET_KEY) return 'tencent-ses'
  if (env && env.RESEND_API_KEY) return 'resend'
  return 'none'
}

function mailFrom(env) {
  return (env && env.MAIL_FROM) || 'SeatMark <noreply@seatmark.cn>'
}

/** 验证码邮件用途文案：login 登录 / reset 重置密码 */
function codeMailCopy(kind, code) {
  const label = kind === 'reset' ? '重置密码验证码' : '登录验证码'
  return {
    subject: `【SeatMark 座签】${label} ${code}`,
    text: `你的${label}是：${code}，10 分钟内有效。如非本人操作请忽略本邮件。`,
  }
}

async function sendCodeMailTencent(env, email, code, kind) {
  const { subject, text } = codeMailCopy(kind, code)
  const templateId = Number(env.TENCENT_SES_TEMPLATE_ID)
  const payloadObj = {
    FromEmailAddress: mailFrom(env),
    Destination: [email],
    Subject: subject,
  }
  if (Number.isFinite(templateId) && templateId > 0) {
    // 国内站触发类邮件建议（部分地域强制）使用审核通过的模板发送
    payloadObj.Template = {
      TemplateID: templateId,
      TemplateData: JSON.stringify({ code, ttl: '10' }),
    }
  } else {
    payloadObj.Simple = {
      Text: btoa(String.fromCharCode(...encoder.encode(text))),
    }
  }
  const payload = JSON.stringify(payloadObj)
  const timestamp = Math.floor(Date.now() / 1000)
  const authorization = await tc3Authorization({
    secretId: env.TENCENT_SES_SECRET_ID,
    secretKey: env.TENCENT_SES_SECRET_KEY,
    service: 'ses',
    host: SES_HOST,
    action: 'SendEmail',
    payload,
    timestamp,
  })
  try {
    const res = await fetch(`https://${SES_HOST}`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json; charset=utf-8',
        Host: SES_HOST,
        'X-TC-Action': 'SendEmail',
        'X-TC-Version': SES_VERSION,
        'X-TC-Timestamp': String(timestamp),
        'X-TC-Region': (env && env.TENCENT_SES_REGION) || 'ap-hongkong',
      },
      body: payload,
    })
    const data = await res.json().catch(() => null)
    const err = data?.Response?.Error
    if (!res.ok || err) {
      console.log(`[mail] SES SendEmail failed: http=${res.status} code=${err?.Code || ''} message=${err?.Message || ''}`)
      return { configured: true, delivered: false, errorCode: err?.Code || `HTTP_${res.status}` }
    }
    return { configured: true, delivered: true }
  } catch (e) {
    console.log(`[mail] SES SendEmail exception: ${e && e.message}`)
    return { configured: true, delivered: false, errorCode: 'FETCH_ERROR' }
  }
}

async function sendCodeMailResend(env, email, code, kind) {
  const { subject, text } = codeMailCopy(kind, code)
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: mailFrom(env),
        to: [email],
        subject,
        text,
      }),
    })
    return { configured: true, delivered: res.ok }
  } catch {
    return { configured: true, delivered: false }
  }
}

/** 发送优先级：腾讯云 SES → Resend → 未配置 */
async function sendCodeMail(env, email, code, kind = 'login') {
  const channel = mailChannel(env)
  if (channel === 'tencent-ses') return sendCodeMailTencent(env, email, code, kind)
  if (channel === 'resend') return sendCodeMailResend(env, email, code, kind)
  return { configured: false, delivered: false }
}

// ---------- 图形验证（图片字符，无状态签名令牌） ----------
/** 答案不区分大小写；字符集排除易混淆的 0/O/1/I/L 等 */
const CAPTCHA_CHARSET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const CAPTCHA_LENGTH = 4

async function captchaAnswerHash(answer, secret) {
  return sha256Hex(`captcha:${String(answer).trim().toUpperCase()}:${secret}`)
}

/** 生成扭曲字符 SVG 验证码图片（边缘运行时无 canvas，用 SVG 绘制） */
function captchaSvg(code) {
  const width = 132
  const height = 44
  // 视觉噪声（干扰线/噪点/字符抖动）非安全用途，不影响答案熵，保留 Math.random
  const rand = (min, max) => min + Math.random() * (max - min)
  const palette = ['#334155', '#1d4ed8', '#0f766e', '#7c3aed', '#b45309']
  const pick = () => palette[Math.floor(Math.random() * palette.length)]
  let parts = `<rect width="${width}" height="${height}" fill="#f8fafc"/>`
  for (let i = 0; i < 3; i++) {
    parts += `<path d="M0 ${rand(6, height - 6).toFixed(1)} Q ${(width / 2).toFixed(1)} ${rand(0, height).toFixed(1)}, ${width} ${rand(6, height - 6).toFixed(1)}" stroke="${pick()}" stroke-opacity="0.35" fill="none" stroke-width="1.2"/>`
  }
  for (let i = 0; i < 14; i++) {
    parts += `<circle cx="${rand(2, width - 2).toFixed(1)}" cy="${rand(2, height - 2).toFixed(1)}" r="${rand(0.6, 1.4).toFixed(1)}" fill="${pick()}" fill-opacity="0.4"/>`
  }
  const step = width / (code.length + 1)
  for (let i = 0; i < code.length; i++) {
    const x = step * (i + 1) + rand(-3, 3)
    const y = height / 2 + rand(-4, 4)
    const rotate = rand(-24, 24).toFixed(1)
    const size = rand(21, 26).toFixed(1)
    parts += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" transform="rotate(${rotate} ${x.toFixed(1)} ${y.toFixed(1)})" font-family="Georgia, 'Times New Roman', serif" font-size="${size}" font-weight="700" fill="${pick()}" text-anchor="middle" dominant-baseline="central">${code[i]}</text>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts}</svg>`
}

/**
 * 验证表单验证码：令牌为服务端签名 JWT，5 分钟内有效，载荷只带 { typ, cid, exp }。
 * 答案哈希不进 JWT（令牌可被客户端 base64 解码，不给离线碎答案的机会），而是存在 KV `captcha:ans:<cid>`（TTL 与令牌一致），
 * 校验时读 KV 比对；另以 token 摘要为 key 在 KV 标记已消费，同一令牌不能重复提交。
 * 本函数只校验（读 ansKey / usedKey），标记已用由调用方在校验通过后、返回响应前同步 `await markCaptchaUsed`：
 * 标记同步写，关闭后台写链 150ms 延起带来的同一令牌双用窗口（其余非安全写入仍走 deferWrite）。
 * 同一 isolate 内的并发重复提交由 pendingCaptchaUsed（usedKey → 令牌过期毫秒）在读 usedKey 与写入之间占位拦截，
 * 调用方在校验后、标记前提前返回（如 429）的占位随令牌过期一起清理。
 * 返回 { result: 'ok' | 'invalid' | 'used', usedKey, ansKey, exp }。
 */
const pendingCaptchaUsed = new Map()

function captchaAnswerKey(cid) {
  return `captcha:ans:${cid}`
}

function prunePendingCaptcha(now) {
  for (const [key, expMs] of pendingCaptchaUsed) {
    if (expMs <= now) pendingCaptchaUsed.delete(key)
  }
}

async function verifyCaptcha(env, kv, token, answer) {
  const invalid = { result: 'invalid', usedKey: null, ansKey: null, exp: 0 }
  if (typeof token !== 'string' || answer === undefined || answer === null) return invalid
  const payload = await verifyJwt(token, getSecret(env))
  if (!payload || payload.typ !== 'captcha' || typeof payload.cid !== 'string' || !payload.cid) {
    return invalid
  }
  const ansKey = captchaAnswerKey(payload.cid)
  const usedKey = `captcha:used:${(await sha256Hex(token)).slice(0, 32)}`
  // 答案键已删（成功消费后删除）而已用标记存在 → 报 used，给前端「请刷新」的准确提示
  const expectedHash = await kv.get(ansKey)
  if (typeof expectedHash !== 'string' || !expectedHash) {
    if (await kv.get(usedKey)) return { result: 'used', usedKey, ansKey, exp: payload.exp }
    return invalid
  }
  if (expectedHash !== (await captchaAnswerHash(answer, getSecret(env)))) return invalid
  if (await kv.get(usedKey)) return { result: 'used', usedKey, ansKey, exp: payload.exp }
  // 读到未用→占位之间无 await：同 isolate 并发的第二个请求在此被拦下
  prunePendingCaptcha(Date.now())
  if (pendingCaptchaUsed.has(usedKey)) return { result: 'used', usedKey, ansKey, exp: payload.exp }
  pendingCaptchaUsed.set(usedKey, Number(payload.exp) * 1000 || Date.now() + CAPTCHA_TTL_SECONDS * 1000)
  return { result: 'ok', usedKey, ansKey, exp: payload.exp }
}

/**
 * 标记验证码已消费（同步写，调用方 await）：写已用标记 + 删除答案键，使答案不再可比对。
 * 写失败只记日志不阻断登录/注册：令牌本身 5 分钟内失效，验证码只是防机器人门槛而非凭据。值内 exp 供人工排查。
 */
async function markCaptchaUsed(kv, captcha) {
  const results = await Promise.allSettled([
    kv.put(captcha.usedKey, JSON.stringify({ exp: captcha.exp }), {
      expirationTtl: CAPTCHA_TTL_SECONDS,
    }),
    captcha.ansKey ? kv.delete(captcha.ansKey) : Promise.resolve(),
  ])
  for (const r of results) {
    if (r.status === 'rejected') console.error('[seatmark-api] captcha 消费标记写入失败:', r.reason)
  }
  pendingCaptchaUsed.delete(captcha.usedKey)
}

function captchaErrorResponse(result, extraHeaders) {
  return json(
    {
      error: result === 'used' ? '验证码已使用，请刷新后重试' : '验证码不正确或已过期，请重试',
      captcha: true,
    },
    400,
    extraHeaders,
  )
}

/**
 * 是否本地开发环境：仅此时允许在邮件未配置的情况下把 devCode 返回给前端。
 * 只看 env.DEV（本地 vite 中间件 devApi.mjs 注入），不看请求 Host——Host 头可由客户端伪造。
 */
function isLocalDev(env) {
  return Boolean(env && env.DEV)
}

/**
 * 存储操作防御重试：Blob 后备链首次调用可能因实例初始化抖动而失败，
 * 短暂等待后重试一次；仍失败则抛出交由调用方降级，避免整个函数 545。
 */
async function kvOpWithRetry(label, op) {
  try {
    return await op()
  } catch (err) {
    console.error(`[seatmark-api] ${label} 首次失败，120ms 后重试:`, err)
    await new Promise((resolve) => setTimeout(resolve, 120))
    return op()
  }
}

// ---------- 路由处理 ----------
/** 顶层兜底：任何未捕获异常都返回结构化 JSON 500，而不是让边缘实例 545 */
export async function onRequest(context) {
  try {
    return withSecurityHeaders(await handleRequest(context))
  } catch (err) {
    if (err instanceof BodyTooLargeError) {
      return withSecurityHeaders(json({ error: '请求内容过长' }, 413, err.headers))
    }
    if (err instanceof SessionRevokedError) {
      return withSecurityHeaders(
        json(
          { error: '登录已失效，请重新登录' },
          401,
          { ...err.headers, 'Set-Cookie': sessionCookie('', 0) },
        ),
      )
    }
    console.error(
      '[seatmark-api] 未捕获异常:',
      context?.request?.method,
      context?.request?.url,
      err,
    )
    return withSecurityHeaders(json({ error: '服务暂时不可用，请稍后重试' }, 500))
  }
}

async function handleRequest(context) {
  const { request, env } = context
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const method = request.method

  if (method === 'OPTIONS') return new Response(null, { status: 204 })

  const { kv, storage, blobStore } = await getStorage(env)
  // Rev 标记仅用于部署观测：探针可确认线上边缘函数版本，改动边缘函数时在 _rev.js 递增
  const storageHeader = { 'X-SeatMark-Storage': storage, [REV_HEADER_NAME]: SEATMARK_REV }

  // 开发默认密钥公开可见：生产缺失 AUTH_SECRET 时会话/验证码/重置码 JWT 可被任意伪造，
  // 必须 fail closed；仅显式放行的本地 dev / 测试允许回退默认值
  if (!hasAuthSecret(env) && !isDevAllowed(env)) {
    if (path === '/api/admin/health' && method === 'GET') {
      // 无法校验管理员会话：只报告配置缺口本身，不暴露其他状态
      return json(
        { error: '服务端未配置 AUTH_SECRET', code: 'auth_secret_missing', authSecretConfigured: false },
        503,
        storageHeader,
      )
    }
    if (!(NO_SECRET_PATHS.has(path) && NO_SECRET_METHODS.has(method))) {
      console.error('[seatmark-api] AUTH_SECRET 未配置，拒绝请求:', method, path)
      return json({ error: 'auth_secret_missing' }, 503, storageHeader)
    }
  }

  // 内存降级跨 isolate 不一致且不持久：验证码、配额、兑换、限流等写入会静默丢失，
  // 生产必须 fail closed；仅显式放行（本地 dev / 测试）时允许
  if (
    storage === 'memory' &&
    !(env && env.SEATMARK_ALLOW_MEMORY_STORAGE === '1') &&
    isMemoryUnsafeRoute(path, method)
  ) {
    console.error(
      '[seatmark-api] 存储降级 memory 且未放行，拒绝持久化写入:',
      method,
      path,
    )
    return json({ error: 'storage_unavailable' }, 503, storageHeader)
  }

  /**
   * 非关键写入移出响应关键路径：平台支持 waitUntil 时响应先行、写入后台完成
   * （生产实测 Blob 写入会间歇性干扰响应收尾导致网关 545）；不支持时回退同步等待。
   * 同一请求的多个后台写串成单链依次执行：并发的后台写同样会干扰收尾。
   */
  let writeChain = null
  const deferWrite = (start) => {
    const run = () =>
      start().catch((err) => {
        console.error('[seatmark-api] 后台写入失败:', err)
      })
    if (typeof context.waitUntil === 'function') {
      // 延迟启动：避免写入与响应回传同时在飞（实测在飞写入同样会干扰收尾导致 545）
      writeChain = writeChain
        ? writeChain.then(run)
        : new Promise((resolve) => setTimeout(resolve, 150)).then(run)
      context.waitUntil(writeChain)
      return
    }
    return run()
  }

  /** 云端模板体积大：Blob 可用时优先 Blob，读取保留 KV 存量兜底 */
  const templateStore = {
    async get(email) {
      if (blobStore) {
        try {
          const fromBlob = await blobStore.get(`tpl:${email}`, { consistency: 'strong' })
          if (fromBlob !== null) return fromBlob
        } catch {
          // Blob 读失败回退 KV
        }
      }
      return kv.get(`tpl:${email}`)
    },
    async put(email, serialized) {
      if (blobStore) {
        try {
          await blobStore.set(`tpl:${email}`, serialized)
          return
        } catch {
          // Blob 写失败回退 KV
        }
      }
      await kv.put(`tpl:${email}`, serialized)
    },
    async delete(email) {
      if (blobStore) {
        try {
          await blobStore.delete(`tpl:${email}`)
        } catch {
          // 删除失败不阻塞
        }
      }
      await kv.delete(`tpl:${email}`)
    },
  }

  /**
   * 读 JSON 请求体，带大小预检：先看 Content-Length，再对实际字节计数，
   * 超限抛 BodyTooLargeError（onRequest 转 413）；非 JSON 返回 null。
   */
  // templates 路由留 4KB 给 {"templates":[...]} 包装，真正的 512KB 上限由路由内按序列化长度判定
  const bodyLimit =
    path === '/api/account/templates' ? TEMPLATES_MAX_BYTES + 4096 : BODY_MAX_BYTES
  async function readBody() {
    const declared = Number(request.headers.get('Content-Length'))
    if (Number.isFinite(declared) && declared > bodyLimit) {
      throw new BodyTooLargeError(storageHeader)
    }
    let raw
    try {
      raw = await request.text()
    } catch {
      return null
    }
    if (encoder.encode(raw).length > bodyLimit) {
      throw new BodyTooLargeError(storageHeader)
    }
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }

  // ----- 认证 -----
  // 表单验证码：图片字符 + 签名令牌（5 分钟有效，答对后一次性消费），注册/登录/重置密码均需携带
  if (path === '/api/auth/captcha' && method === 'GET') {
    const captchaRlKey = `rl:captcha:${await sha256Hex(clientIp(request))}:${today()}`
    const captchaCount = await getCounter(kv, captchaRlKey)
    if (captchaCount >= CAPTCHA_IP_DAILY_LIMIT) {
      return json({ error: '请求过于频繁，请明天再试' }, 429, storageHeader)
    }
    await deferWrite(() => kv.put(captchaRlKey, String(captchaCount + 1), dailyTtl))
    let code = ''
    for (let i = 0; i < CAPTCHA_LENGTH; i++) {
      code += CAPTCHA_CHARSET[randomInt(CAPTCHA_CHARSET.length)]
    }
    // 答案哈希只落 KV，令牌仅携带 CSPRNG 生成的答案键 ID
    const cid = randomId()
    await kv.put(captchaAnswerKey(cid), await captchaAnswerHash(code, getSecret(env)), {
      expirationTtl: CAPTCHA_TTL_SECONDS,
    })
    const token = await signJwt(
      {
        typ: 'captcha',
        cid,
        exp: Math.floor(Date.now() / 1000) + CAPTCHA_TTL_SECONDS,
      },
      getSecret(env),
    )
    const svgBytes = new TextEncoder().encode(captchaSvg(code))
    const image = `data:image/svg+xml;base64,${btoa(String.fromCharCode(...svgBytes))}`
    return json({ image, token }, 200, storageHeader)
  }

  if (path === '/api/auth/code' && method === 'POST') {
    const body = await readBody()
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!isValidEmail(email)) return json({ error: '邮箱格式不正确' }, 400, storageHeader)

    const codeKey = `code:${email}`
    const limit = await checkCodeRateLimit(kv, { ip: clientIp(request), email, recordKey: codeKey })
    if (limit.limited) return codeRateLimitResponse(limit.limited, storageHeader)

    const code = randomDigits(6)
    await kv.put(
      codeKey,
      JSON.stringify({ code, sentAt: Date.now(), exp: Date.now() + CODE_TTL_MS, attempts: 0 }),
      codeTtl,
    )
    await limit.commit()

    const { configured, delivered, errorCode } = await sendCodeMail(env, email, code)
    if (delivered) return json({ ok: true, delivery: 'email' }, 200, storageHeader)
    if (!configured) {
      // 邮件服务未配置：仅本地开发环境把 devCode 回显给前端供联调，线上一律报错
      if (isLocalDev(env)) {
        return json({ ok: true, delivery: 'stub', devCode: code }, 200, storageHeader)
      }
      return json({ error: '邮件服务未配置，请联系管理员' }, 503, storageHeader)
    }
    // 错误码只标识邮件服务商返回的错误类别（不含用户数据），便于管理员在不看函数日志的情况下定位配置问题
    return json({ error: '验证码发送失败，请稍后再试' }, 502, {
      ...storageHeader,
      ...(errorCode ? { 'X-SeatMark-Mail-Error': String(errorCode).slice(0, 64) } : {}),
    })
  }

  if (path === '/api/auth/verify' && method === 'POST') {
    const body = await readBody()
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const code = typeof body?.code === 'string' ? body.code.trim() : ''
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return json({ error: '邮箱或验证码格式不正确' }, 400, storageHeader)
    }

    const codeKey = `code:${email}`
    const raw = await kv.get(codeKey)
    if (!raw) return json({ error: '验证码已过期，请重新获取' }, 400, storageHeader)
    let record
    try {
      record = JSON.parse(raw)
    } catch {
      return json({ error: '验证码已过期，请重新获取' }, 400, storageHeader)
    }
    if (record.exp < Date.now()) {
      await kv.delete(codeKey)
      return json({ error: '验证码已过期，请重新获取' }, 400, storageHeader)
    }
    if (record.attempts >= CODE_MAX_ATTEMPTS) {
      await kv.delete(codeKey)
      return json({ error: '尝试次数过多，请重新获取验证码' }, 429, storageHeader)
    }
    if (record.code !== code) {
      record.attempts += 1
      await kv.put(codeKey, JSON.stringify(record), codeTtl)
      return json({ error: '验证码不正确' }, 400, storageHeader)
    }

    let user = await getUser(kv, email)
    const now = new Date().toISOString()
    if (!user) {
      user = { email, createdAt: now, lastLoginAt: now, loginCount: 1, templateCount: 0 }
    } else {
      user.lastLoginAt = now
      user.loginCount = (user.loginCount || 0) + 1
    }
    await putUser(kv, user)

    const token = await signSessionToken(email, env)
    // 会话签发成功后才消费验证码：中途实例异常时码仍有效，用户重试同一码即可
    await deferWrite(() => kv.delete(codeKey))
    return json(
      { ok: true, user: await publicUser(kv, email, env, user, deferWrite) },
      200,
      { ...storageHeader, 'Set-Cookie': sessionCookie(token) },
    )
  }

  if (path === '/api/auth/register' && method === 'POST') {
    const body = await readBody()
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!isValidEmail(email)) return json({ error: '邮箱格式不正确' }, 400, storageHeader)
    if (!isValidPassword(password)) {
      return json(
        { error: `密码长度需在 ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} 位之间` },
        400,
        storageHeader,
      )
    }
    const captcha = await verifyCaptcha(env, kv, body?.captchaToken, body?.captchaAnswer)
    if (captcha.result !== 'ok') return captchaErrorResponse(captcha.result, storageHeader)

    const ip = clientIp(request)
    const regKey = `rl:reg:${await sha256Hex(ip)}:${today()}`
    const regCount = await getCounter(kv, regKey)
    if (regCount >= REGISTER_IP_DAILY_LIMIT) {
      return json({ error: '请求过于频繁，请明天再试' }, 429, storageHeader)
    }
    await deferWrite(() => kv.put(regKey, String(regCount + 1), dailyTtl))
    // 验证码已校验通过：后续无论注册成否都算消费；标记同步写，关闭 150ms 双用窗口
    await markCaptchaUsed(kv, captcha)

    let user = await getUser(kv, email)
    if (user && user.passwordHash) {
      return json({ error: '该邮箱已注册，请直接登录' }, 409, storageHeader)
    }
    const now = new Date().toISOString()
    const isNewAccount = !user
    if (!user) {
      user = { email, createdAt: now, lastLoginAt: now, loginCount: 1, templateCount: 0 }
      // 新注册赠 7 天专业版试用（仅首次建账，历史验证码账号补设密码不重复赠送）
      grantProDays(user, TRIAL_DAYS_REGISTER)
    } else {
      // 历史验证码账号未设密码：首次注册即补设密码
      user.lastLoginAt = now
      user.loginCount = (user.loginCount || 0) + 1
    }

    // 邀请裂变：新用户携带邀请码（分享码）注册，双方各赠 7 天专业版，邀请方可叠加
    const inviteCode =
      typeof body?.inviteCode === 'string' && /^[0-9a-f]{8}$/.test(body.inviteCode.trim())
        ? body.inviteCode.trim()
        : ''
    if (isNewAccount && inviteCode) {
      const inviter = await kv.get(`share:code:${inviteCode}`)
      if (inviter && inviter !== email) {
        grantProDays(user, INVITE_BONUS_DAYS)
        user.invitedBy = inviter
        deferWrite(async () => {
          const inviterUser = await getUser(kv, inviter)
          if (!inviterUser) return
          grantProDays(inviterUser, INVITE_BONUS_DAYS)
          inviterUser.inviteCount = (inviterUser.inviteCount || 0) + 1
          await putUser(kv, inviterUser)
        })
      }
    }

    user.passwordHash = await hashPassword(password)
    user.passwordSetAt = now
    await putUser(kv, user)

    const token = await signSessionToken(email, env)
    return json(
      { ok: true, user: await publicUser(kv, email, env, user, deferWrite) },
      200,
      { ...storageHeader, 'Set-Cookie': sessionCookie(token) },
    )
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const body = await readBody()
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!isValidEmail(email) || typeof password !== 'string' || !password) {
      return json({ error: '邮箱或密码格式不正确' }, 400, storageHeader)
    }
    const captcha = await verifyCaptcha(env, kv, body?.captchaToken, body?.captchaAnswer)
    if (captcha.result !== 'ok') return captchaErrorResponse(captcha.result, storageHeader)

    // 连续失败限流（按邮箱，15 分钟窗口）
    const failKey = `pwfail:${email}`
    let fails = { count: 0, firstAt: Date.now() }
    const failsRaw = await kv.get(failKey)
    if (failsRaw) {
      try {
        const parsed = JSON.parse(failsRaw)
        if (Date.now() - parsed.firstAt < LOGIN_FAIL_WINDOW_MS) fails = parsed
      } catch {
        // 损坏记录直接重置
      }
    }
    if (fails.count >= LOGIN_FAIL_LIMIT) {
      return json({ error: '失败次数过多，请 15 分钟后再试' }, 429, storageHeader)
    }
    // 验证码已校验通过：凭据对错都算消费（防一题多猜）；标记同步写，关闭 150ms 双用窗口
    await markCaptchaUsed(kv, captcha)

    const user = await getUser(kv, email)
    // 账号不存在 / 未设密码与密码错误同文案同状态码，且都跑一次 PBKDF2 抹平时序；
    // 未设密码的存量账号同样计入失败计数，不存在的邮箱不落计数键
    let ok = false
    if (user && user.passwordHash) {
      ok = await verifyPassword(password, user.passwordHash)
    } else {
      await verifyPassword(password, DUMMY_PASSWORD_HASH)
    }
    if (!user) return json({ error: '邮箱或密码不正确' }, 401, storageHeader)
    if (!ok) {
      fails.count += 1
      await deferWrite(() =>
        kv.put(failKey, JSON.stringify(fails), { expirationTtl: PWFAIL_KEY_TTL_SECONDS }),
      )
      return json({ error: '邮箱或密码不正确' }, 401, storageHeader)
    }
    const now = new Date().toISOString()
    user.lastLoginAt = now
    user.loginCount = (user.loginCount || 0) + 1
    // 登录统计更新与限流计数清零都非关键：后台完成，响应不等 Blob 写回；无失败记录时不白写
    if (failsRaw) await deferWrite(() => kv.delete(failKey))
    await deferWrite(() => putUser(kv, user))

    const token = await signSessionToken(email, env)
    return json(
      { ok: true, user: await publicUser(kv, email, env, user, deferWrite) },
      200,
      { ...storageHeader, 'Set-Cookie': sessionCookie(token) },
    )
  }

  // 找回密码第一步：向邮箱发送重置验证码（防枚举：未注册邮箱同样返回 ok，只是不发信）
  if (path === '/api/auth/reset-code' && method === 'POST') {
    const body = await readBody()
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!isValidEmail(email)) return json({ error: '邮箱格式不正确' }, 400, storageHeader)
    const captcha = await verifyCaptcha(env, kv, body?.captchaToken, body?.captchaAnswer)
    if (captcha.result !== 'ok') return captchaErrorResponse(captcha.result, storageHeader)

    const resetKey = `reset:${email}`
    const limit = await checkCodeRateLimit(kv, { ip: clientIp(request), email, recordKey: resetKey })
    if (limit.limited) return codeRateLimitResponse(limit.limited, storageHeader)
    // 标记同步写，关闭 150ms 双用窗口
    await markCaptchaUsed(kv, captcha)

    await limit.commit()

    const user = await getUser(kv, email)
    if (!user || !user.passwordHash) {
      // 防邮箱枚举：不透露该邮箱是否已注册，直接返回成功但不发信
      return json({ ok: true, delivery: 'email' }, 200, storageHeader)
    }

    const code = randomDigits(6)
    await kv.put(
      resetKey,
      JSON.stringify({ code, sentAt: Date.now(), exp: Date.now() + CODE_TTL_MS, attempts: 0 }),
      codeTtl,
    )

    const { configured, delivered, errorCode } = await sendCodeMail(env, email, code, 'reset')
    if (delivered) return json({ ok: true, delivery: 'email' }, 200, storageHeader)
    if (!configured) {
      if (isLocalDev(env)) {
        return json({ ok: true, delivery: 'stub', devCode: code }, 200, storageHeader)
      }
      return json({ error: '邮件服务未配置，请联系管理员' }, 503, storageHeader)
    }
    return json({ error: '验证码发送失败，请稍后再试' }, 502, {
      ...storageHeader,
      ...(errorCode ? { 'X-SeatMark-Mail-Error': String(errorCode).slice(0, 64) } : {}),
    })
  }

  // 找回密码第二步：验重置码 + 设新密码，成功后直接登录
  if (path === '/api/auth/reset-password' && method === 'POST') {
    const body = await readBody()
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const code = typeof body?.code === 'string' ? body.code.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
      return json({ error: '邮箱或验证码格式不正确' }, 400, storageHeader)
    }
    if (!isValidPassword(password)) {
      return json(
        { error: `密码长度需在 ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} 位之间` },
        400,
        storageHeader,
      )
    }

    const resetKey = `reset:${email}`
    const raw = await kv.get(resetKey)
    if (!raw) return json({ error: '验证码已过期，请重新获取' }, 400, storageHeader)
    let record
    try {
      record = JSON.parse(raw)
    } catch {
      return json({ error: '验证码已过期，请重新获取' }, 400, storageHeader)
    }
    if (record.exp < Date.now()) {
      await kv.delete(resetKey)
      return json({ error: '验证码已过期，请重新获取' }, 400, storageHeader)
    }
    if (record.attempts >= CODE_MAX_ATTEMPTS) {
      await kv.delete(resetKey)
      return json({ error: '尝试次数过多，请重新获取验证码' }, 429, storageHeader)
    }
    if (record.code !== code) {
      record.attempts += 1
      await kv.put(resetKey, JSON.stringify(record), codeTtl)
      return json({ error: '验证码不正确' }, 400, storageHeader)
    }

    const user = await getUser(kv, email)
    if (!user) {
      await kv.delete(resetKey)
      return json({ error: '该邮箱尚未注册' }, 404, storageHeader)
    }
    const now = new Date().toISOString()
    user.passwordHash = await hashPassword(password)
    user.passwordSetAt = now
    user.lastLoginAt = now
    user.loginCount = (user.loginCount || 0) + 1
    await putUser(kv, user)
    // 重置成功后后台清理：重置码作废 + 登录失败计数归零
    await deferWrite(() => kv.delete(resetKey))
    await deferWrite(() => kv.delete(`pwfail:${email}`))

    const token = await signSessionToken(email, env)
    return json(
      { ok: true, user: await publicUser(kv, email, env, user, deferWrite) },
      200,
      { ...storageHeader, 'Set-Cookie': sessionCookie(token) },
    )
  }

  if (path === '/api/auth/me' && method === 'GET') {
    const session = await resolveSession(request, env, kv)
    if (session.revoked) {
      // 注销后的旧会话：按匿名口径返回并清 cookie，前端据此清本地登录标记
      return json({ user: null }, 200, { ...storageHeader, 'Set-Cookie': sessionCookie('', 0) })
    }
    if (!session.email) return json({ user: null }, 200, storageHeader)
    return json({ user: await publicUser(kv, session.email, env) }, 200, storageHeader)
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    return json({ ok: true }, 200, { ...storageHeader, 'Set-Cookie': sessionCookie('', 0) })
  }

  // ----- 账号注销（删除与账号关联的全部个人信息） -----
  if (path === '/api/account/delete' && method === 'POST') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)
    // 先写墓碑再删数据：墓碑写入失败则整个注销失败（onRequest 转 500），不会出现“数据已删而旧会话仍可用”
    await kv.put(revokedSessionKey(email), String(Date.now()), {
      expirationTtl: SESSION_TTL_SECONDS,
    })
    const shareCode = await kv.get(`share:owner:${email}`)
    await kv.delete(`user:${email}`)
    await templateStore.delete(email)
    if (shareCode) {
      await kv.delete(`share:owner:${email}`)
      await kv.delete(`share:code:${shareCode}`)
    }
    try {
      const usage = await kv.list({ prefix: `usage:${email}:`, limit: 64 })
      for (const { name } of usage.keys || []) await kv.delete(name)
      const bonus = await kv.list({ prefix: `bonus:${email}:`, limit: 64 })
      for (const { name } of bonus.keys || []) await kv.delete(name)
    } catch {
      // 计数键按日过期，删除失败不阻塞注销
    }
    return json({ ok: true }, 200, { ...storageHeader, 'Set-Cookie': sessionCookie('', 0) })
  }

  // ----- 云端模板 -----
  if (path === '/api/account/templates') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)

    if (method === 'GET') {
      const raw = await templateStore.get(email)
      let templates = []
      if (raw) {
        try {
          templates = JSON.parse(raw)
        } catch {
          templates = []
        }
      }
      return json({ templates }, 200, storageHeader)
    }

    if (method === 'PUT') {
      const body = await readBody()
      if (!body || !Array.isArray(body.templates)) {
        return json({ error: '请求体需要 templates 数组' }, 400, storageHeader)
      }
      const serialized = JSON.stringify(body.templates)
      if (serialized.length > TEMPLATES_MAX_BYTES) {
        return json({ error: '模板数据超过 512KB 上限' }, 413, storageHeader)
      }
      await templateStore.put(email, serialized)
      const user = (await getUser(kv, email)) || {
        email,
        createdAt: new Date().toISOString(),
        loginCount: 1,
      }
      user.templateCount = body.templates.length
      user.templateUpdatedAt = new Date().toISOString()
      await putUser(kv, user)
      return json(
        { ok: true, count: body.templates.length, updatedAt: user.templateUpdatedAt },
        200,
        storageHeader,
      )
    }
    return json({ error: '请求方法不支持' }, 405, storageHeader)
  }

  // ----- 配额 -----
  if (path === '/api/quota' && method === 'GET') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) {
      return json(
        { anonymous: true, limit: QUOTA_ANON_DAILY, loggedInLimit: QUOTA_USER_DAILY },
        200,
        storageHeader,
      )
    }
    return json({ anonymous: false, ...(await quotaStatus(kv, email)) }, 200, storageHeader)
  }

  if (path === '/api/quota/consume' && method === 'POST') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)
    // 幂等键：同一次导出重试（网络重发 / 5xx 重试）不重复扣减；非法或缺失按无键处理。
    // KV 无条件写，本项为幂等而非严格原子，并发窗口与 redeem 两段式同级别
    const body = await readBody()
    const exportId = normalizeExportId(body?.exportId)
    const status = await quotaStatus(kv, email)
    const idempotencyKey = exportId ? `usage:${email}:${status.date}:id:${exportId}` : null
    if (idempotencyKey && (await kv.get(idempotencyKey))) {
      return json({ ok: true, already: true, ...status }, 200, storageHeader)
    }
    if (status.remaining <= 0) {
      return json({ error: '今日无水印导出次数已用完', ...status }, 429, storageHeader)
    }
    // 幂等键先落、计数后落：中途失败最坏是少扣一次，而不是重试双扣
    const used = status.used + 1
    if (idempotencyKey) await kv.put(idempotencyKey, '1', dailyTtl)
    await kv.put(`usage:${email}:${status.date}`, String(used), dailyTtl)
    return json(
      { ok: true, ...status, used, remaining: status.limit - used },
      200,
      storageHeader,
    )
  }

  // ----- 兑换码 -----
  if (path === '/api/redeem' && method === 'POST') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)

    // IP 日限频：防暴力枚举兑换码
    const ip = clientIp(request)
    const rlKey = `rl:redeem:${await sha256Hex(ip)}:${today()}`
    const attempts = await getCounter(kv, rlKey)
    if (attempts >= REDEEM_IP_DAILY_LIMIT) {
      return json({ error: '尝试次数过多，请明天再试' }, 429, storageHeader)
    }

    const body = await readBody()
    const code = normalizeRedeemCode(body?.code)
    if (!code) {
      await deferWrite(() => kv.put(rlKey, String(attempts + 1), dailyTtl))
      return json({ error: '兑换码格式不正确' }, 400, storageHeader)
    }

    const { key: recordKey, record } = await getRedeemRecord(kv, code)
    if (!record) {
      await deferWrite(() => kv.put(rlKey, String(attempts + 1), dailyTtl))
      return json({ error: '兑换码无效' }, 400, storageHeader)
    }
    const user = await getUser(kv, email)
    if (!user) return json({ error: '请先登录' }, 401, storageHeader)
    if (record.usedBy) {
      // 幂等：同一用户重试已兑换成功的码（如 5xx 后重试）直接返回当前会员状态
      if (record.usedBy === email) {
        return json({ ok: true, already: true, pro: proStatus(user) }, 200, storageHeader)
      }
      return json({ error: '兑换码已被使用' }, 409, storageHeader)
    }

    // 两段式核销（KV 无条件写）：先写入认领声明，延迟回读确认声明仍归本人后才发放，
    // 将并发双发窗口收窄到写-写重叠的毫秒级；核销与发放均同步落库
    record.usedBy = email
    record.usedAt = new Date().toISOString()
    await kv.put(recordKey, JSON.stringify(record))
    await new Promise((resolve) => setTimeout(resolve, 60))
    const confirmRaw = await kv.get(recordKey)
    let confirmed = null
    try {
      confirmed = confirmRaw ? JSON.parse(confirmRaw) : null
    } catch {
      confirmed = null
    }
    if (confirmed && confirmed.usedBy && confirmed.usedBy !== email) {
      return json({ error: '兑换码已被使用' }, 409, storageHeader)
    }
    // 回读为空/损坏，或发放落库失败：回滚认领声明，避免码被标记已用却未发放（死码）
    const rollbackClaim = async () => {
      record.usedBy = null
      record.usedAt = null
      try {
        await kv.put(recordKey, JSON.stringify(record))
      } catch (e) {
        console.error('[seatmark-api] redeem 回滚失败:', e instanceof Error ? e.message : String(e))
      }
    }
    if (!confirmed || confirmed.usedBy !== email) {
      await rollbackClaim()
      return json({ error: '兑换未完成，请稍后重试' }, 503, storageHeader)
    }
    try {
      grantProDays(user, record.days)
      await putUser(kv, user)
    } catch (e) {
      console.error('[seatmark-api] redeem 发放失败:', e instanceof Error ? e.message : String(e))
      await rollbackClaim()
      return json({ error: '兑换未完成，请稍后重试' }, 503, storageHeader)
    }
    return json({ ok: true, days: record.days, pro: proStatus(user) }, 200, storageHeader)
  }

  // ----- 支付：下单（alipay.trade.page.pay 网页支付表单） -----
  if (path === '/api/pay/order' && method === 'POST') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)
    const body = await readBody()
    const plan = PAY_PLANS[body && body.plan]
    if (!plan) return json({ error: '套餐不存在' }, 400, storageHeader)
    const rlKey = `rl:payorder:${email}:${today()}`
    const orderCount = await getCounter(kv, rlKey)
    if (orderCount >= PAY_ORDER_DAILY_LIMIT) {
      return json({ error: '今日下单次数过多，请明天再试' }, 429, storageHeader)
    }
    let cfg
    try {
      cfg = await loadAlipayConfig(env, url.origin)
    } catch (e) {
      if (e instanceof AlipayConfigError) {
        return json({ error: '支付暂未开通', code: 'pay_not_configured' }, 503, storageHeader)
      }
      throw e
    }
    const orderNo = `SM${Date.now().toString(36).toUpperCase()}${randomToken(8, HEX_ALPHABET).toUpperCase()}`
    const order = {
      no: orderNo,
      email,
      plan: body.plan,
      amount: plan.amount,
      days: plan.days,
      subject: plan.subject,
      status: 'wait_pay',
      createdAt: new Date().toISOString(),
      lastQueryAt: 0,
      events: [],
    }
    const paymentHtml = await pagePayFormHtml(cfg, {
      outTradeNo: orderNo,
      totalAmount: plan.amount,
      subject: plan.subject,
    })
    await kv.put(rlKey, String(orderCount + 1), dailyTtl)
    await putPayOrder(kv, order)
    return json({ ok: true, orderNo, amount: plan.amount, days: plan.days, paymentHtml }, 200, storageHeader)
  }

  // ----- 支付：订单查询 + 主动补偿（alipay.trade.query 兜底漏通知） -----
  if (path === '/api/pay/order' && method === 'GET') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)
    const no = (url.searchParams.get('no') || '').trim()
    const order = no ? await getPayOrder(kv, no) : null
    if (!order || (order.email !== email && !isAdmin(email, env))) {
      return json({ error: '订单不存在' }, 404, storageHeader)
    }
    if (order.status === 'wait_pay' && url.searchParams.get('refresh') === '1') {
      const now = Date.now()
      if (now - (order.lastQueryAt || 0) >= PAY_QUERY_MIN_INTERVAL_MS) {
        order.lastQueryAt = now
        try {
          const cfg = await loadAlipayConfig(env, url.origin)
          const res = await alipayExec(cfg, 'alipay.trade.query', { out_trade_no: order.no })
          if (res.code === '10000' && (res.trade_status === 'TRADE_SUCCESS' || res.trade_status === 'TRADE_FINISHED')) {
            if (normalizeAmount(res.total_amount) !== normalizeAmount(order.amount)) {
              order.lastQueryError = 'amount_mismatch'
            } else {
              await markOrderPaid(kv, order, res.trade_no, 'query')
            }
          } else if (res.code === '10000' && res.trade_status === 'TRADE_CLOSED') {
            order.status = 'closed'
          }
          order.lastQueryError = order.lastQueryError || null
        } catch (e) {
          if (e instanceof AlipayConfigError) order.lastQueryError = 'pay_not_configured'
          else if (e instanceof AlipayApiError) order.lastQueryError = e.message
          else throw e
        }
        await putPayOrder(kv, order)
      }
    }
    const user = await getUser(kv, order.email)
    return json(
      {
        order: {
          no: order.no,
          plan: order.plan,
          amount: order.amount,
          days: order.days,
          status: order.status,
          tradeNo: order.tradeNo || null,
          paidAt: order.paidAt || null,
        },
        pro: proStatus(user),
      },
      200,
      storageHeader,
    )
  }

  // ----- 支付：异步通知（验签 → 归属/金额/卖家校验 → notify_id 幂等 → 发放 → success） -----
  if (path === '/api/pay/notify' && method === 'POST') {
    const reply = (text, status = 200) =>
      new Response(text, {
        status,
        headers: { 'Content-Type': 'text/plain;charset=utf-8', ...storageHeader },
      })
    const declaredLen = Number(request.headers.get('Content-Length'))
    if (Number.isFinite(declaredLen) && declaredLen > BODY_MAX_BYTES) return reply('fail')
    const raw = await request.text()
    if (encoder.encode(raw).length > BODY_MAX_BYTES) return reply('fail')
    const params = {}
    for (const [k, v] of new URLSearchParams(raw)) params[k] = v

    let cfg
    try {
      cfg = await loadAlipayConfig(env, url.origin)
    } catch {
      return reply('fail')
    }
    if (params.app_id !== cfg.appId) return reply('fail')
    if (!(await verifyAlipayNotify(cfg, params))) return reply('fail')

    const order = params.out_trade_no ? await getPayOrder(kv, params.out_trade_no) : null
    if (!order) return reply('fail')
    if (normalizeAmount(order.amount) !== normalizeAmount(params.total_amount)) return reply('fail')
    if (cfg.sellerId && params.seller_id !== cfg.sellerId) return reply('fail')
    if (cfg.sellerEmail && params.seller_email !== cfg.sellerEmail) return reply('fail')

    // 幂等：同一 notify_id 只处理一次；订单已支付时重复通知直接 success
    const notifyId = params.notify_id || ''
    const eventKey = notifyId ? `payevent:${notifyId}` : null
    if (eventKey && (await kv.get(eventKey))) return reply('success')
    if (eventKey) await kv.put(eventKey, order.no, dailyTtl)

    const isPaidNotify =
      (params.trade_status === 'TRADE_SUCCESS' || params.trade_status === 'TRADE_FINISHED') &&
      !params.out_biz_no &&
      !params.gmt_refund &&
      !params.refund_fee
    if (isPaidNotify) {
      try {
        await markOrderPaid(kv, order, params.trade_no, 'notify')
      } catch (e) {
        console.error('[seatmark-api] 支付通知发放失败:', e)
        return reply('fail')
      }
    } else {
      order.events = [...(order.events || []), { status: params.trade_status || 'unknown', at: new Date().toISOString() }].slice(-20)
      if (params.trade_status === 'TRADE_CLOSED' && order.status === 'wait_pay') order.status = 'closed'
      await putPayOrder(kv, order)
    }
    return reply('success')
  }

  // ----- 分享裂变 -----
  if (path === '/api/share/mine' && method === 'GET') {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)
    return json(await shareStats(kv, email), 200, storageHeader)
  }

  if (path === '/api/share/visit' && method === 'POST') {
    const body = await readBody()
    const code = typeof body?.code === 'string' ? body.code.trim() : ''
    if (!/^[0-9a-f]{8}$/.test(code)) return json({ error: '分享码无效' }, 400, storageHeader)
    const owner = await kv.get(`share:code:${code}`)
    if (!owner) return json({ error: '分享码无效' }, 400, storageHeader)

    // 访问者本人打开自己的链接不计数
    const visitor = (await resolveSession(request, env, kv)).email
    if (visitor && visitor === owner) return json({ ok: true, counted: false }, 200, storageHeader)

    // IP + 日去重
    const ipHash = await sha256Hex(clientIp(request))
    const dedupeKey = `sharevisit:${code}:${ipHash}:${today()}`
    if (await kv.get(dedupeKey)) return json({ ok: true, counted: false }, 200, storageHeader)
    await kv.put(dedupeKey, '1', dailyTtl)

    await kv.put(
      `sharestat:visits:${code}`,
      String((await getCounter(kv, `sharestat:visits:${code}`)) + 1),
    )

    // 赠送次数（每日封顶）
    const bonusKey = `bonus:${owner}:${today()}`
    const bonusToday = await getCounter(kv, bonusKey)
    if (bonusToday < SHARE_BONUS_DAILY_CAP) {
      const granted = Math.min(SHARE_BONUS_PER_VISIT, SHARE_BONUS_DAILY_CAP - bonusToday)
      await kv.put(bonusKey, String(bonusToday + granted), dailyTtl)
      await kv.put(
        `sharestat:bonus:${code}`,
        String((await getCounter(kv, `sharestat:bonus:${code}`)) + granted),
      )
      return json({ ok: true, counted: true, granted }, 200, storageHeader)
    }
    return json({ ok: true, counted: true, granted: 0 }, 200, storageHeader)
  }

  // ----- 模板短码分享（微信扫码用短 URL，KV 只存模板设计负载，不含任何名单数据） -----
  if (path === '/api/share/tpl' && method === 'POST') {
    const body = await readBody()
    const payload = typeof body?.payload === 'string' ? body.payload.trim() : ''
    if (!/^v[01]\.[A-Za-z0-9_-]{1,20000}$/.test(payload)) {
      return json({ error: '模板负载无效' }, 400, storageHeader)
    }
    const shareRlKey = `rl:tplshare:${await sha256Hex(clientIp(request))}:${today()}`
    let shareCount
    try {
      shareCount = await kvOpWithRetry('tplshare 限频读取', () => getCounter(kv, shareRlKey))
    } catch (err) {
      console.error('[seatmark-api] tplshare 限频读取重试后仍失败:', err)
      return json({ error: '分享服务暂时不可用，请稍后重试' }, 503, storageHeader)
    }
    if (shareCount >= SHARE_TPL_IP_DAILY_LIMIT) {
      return json({ error: '请求过于频繁，请明天再试' }, 429, storageHeader)
    }
    await deferWrite(() => kv.put(shareRlKey, String(shareCount + 1), dailyTtl))
    // 内容寻址短码：同一模板重复分享得到同一短码，天然去重
    const code = (await sha256Hex(payload)).slice(0, 10)
    try {
      await kvOpWithRetry('tplshare 写入', () => kv.put(`tplshare:${code}`, payload, tplshareTtl))
    } catch (err) {
      console.error('[seatmark-api] tplshare 写入重试后仍失败:', err)
      return json({ error: '分享服务暂时不可用，请稍后重试' }, 503, storageHeader)
    }
    return json({ ok: true, code, expiresInSeconds: TPLSHARE_TTL_SECONDS }, 200, storageHeader)
  }

  if (path === '/api/share/tpl' && method === 'GET') {
    const code = (url.searchParams.get('code') || '').trim()
    if (!/^[0-9a-f]{10}$/.test(code)) return json({ error: '短码无效' }, 400, storageHeader)
    let payload
    try {
      payload = await kvOpWithRetry('tplshare 读取', () => kv.get(`tplshare:${code}`))
    } catch (err) {
      console.error('[seatmark-api] tplshare 读取重试后仍失败:', err)
      return json({ error: '分享服务暂时不可用，请稍后重试' }, 503, storageHeader)
    }
    if (!payload) {
      return json({ error: '分享链接已过期或不存在', code: 'tplshare_not_found' }, 404, storageHeader)
    }
    return json({ ok: true, payload }, 200, storageHeader)
  }

  // ----- 访客统计（自建口径：IP+日去重，按国家/一级页面计数，不受广告拦截与 GFW 影响） -----
  if (path === '/api/analytics/pv' && method === 'POST') {
    // 统计写入属于旁路遥测：边缘存储瞬态波动时静默降级返回 200，避免污染前端控制台
    try {
      // IP + 日去重：同客户端当日重复上报只计一次（NAT 共享出口会低估，与 share/visit 同口径）
      const ipHash = await sha256Hex(clientIp(request))
      const dedupeKey = `pvdedupe:${ipHash}:${today()}`
      if (await kv.get(dedupeKey)) {
        return json({ ok: true, counted: false }, 200, storageHeader)
      }
      await kv.put(dedupeKey, '1', dailyTtl)

      const cc = pvCountryCode(request)
      const page = pvPageKey((await readBody())?.path)
      const date = today()
      await deferWrite(async () => {
        for (const key of [
          `ana:pv:${date}:total`,
          `ana:pv:${date}:cc:${cc}`,
          `ana:pv:${date}:p:${page}`,
        ]) {
          const n = await getCounter(kv, key)
          await kv.put(key, String(n + 1), anaTtl)
        }
      })
      return json({ ok: true, counted: true, country: cc }, 200, storageHeader)
    } catch {
      return json({ ok: true, counted: false }, 200, storageHeader)
    }
  }

  // ----- 团队版预订 -----
  if (path === '/api/team/reserve' && method === 'POST') {
    const body = await readBody()
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const teamSize = typeof body?.teamSize === 'string' ? body.teamSize.trim() : ''
    const note = typeof body?.note === 'string' ? body.note.trim() : ''
    if (!isValidEmail(email)) return json({ error: '邮箱格式不正确' }, 400, storageHeader)
    if (teamSize.length > 50 || note.length > 500) {
      return json({ error: '内容过长' }, 400, storageHeader)
    }
    const reserveRlKey = `rl:reserve:${await sha256Hex(clientIp(request))}:${today()}`
    const reserveCount = await getCounter(kv, reserveRlKey)
    if (reserveCount >= RESERVE_IP_DAILY_LIMIT) {
      return json({ error: '请求过于频繁，请明天再试' }, 429, storageHeader)
    }
    await deferWrite(() => kv.put(reserveRlKey, String(reserveCount + 1), dailyTtl))
    const id = `${Date.now()}-${randomToken36(6)}`
    await kv.put(
      `reserve:${id}`,
      JSON.stringify({ email, teamSize, note, createdAt: new Date().toISOString() }),
      reserveTtl,
    )
    return json({ ok: true }, 200, storageHeader)
  }

  // ----- 公告（公开读取；极少变化，允许边缘/浏览器短缓存，管理端 PUT 后最多 5 分钟内对访客生效） -----
  if (path === '/api/announcement' && (method === 'GET' || method === 'HEAD')) {
    const cacheHeader = { ...storageHeader, 'Cache-Control': ANNOUNCEMENT_CACHE_CONTROL }
    // 账号服务可用性随公告一并下发：首页等匿名页面不额外探测 /api/auth/me 也能收起「注册送 7 天」利益点
    const authService = hasAuthSecret(env) || isDevAllowed(env) ? 'ok' : 'auth_secret_missing'
    let raw = null
    try {
      raw = await kv.get('announcement')
    } catch {
      raw = null
    }
    let res
    if (!raw) res = json({ announcement: null, authService }, 200, cacheHeader)
    else {
      try {
        res = json({ announcement: JSON.parse(raw), authService }, 200, cacheHeader)
      } catch {
        res = json({ announcement: null, authService }, 200, cacheHeader)
      }
    }
    return method === 'HEAD' ? headOf(res) : res
  }

  // ----- 管理端 -----
  if (path.startsWith('/api/admin/')) {
    const email = await currentUserEmail(request, env, kv, storageHeader)
    if (!email) return json({ error: '请先登录' }, 401, storageHeader)
    if (!isAdmin(email, env)) return json({ error: '无管理权限' }, 403, storageHeader)

    if (path === '/api/admin/health' && method === 'GET') {
      return json(
        {
          kvBound: storage === 'kv',
          blobAvailable: await probeBlob(blobStore),
          storage,
          mailConfigured: mailChannel(env) !== 'none',
          mailChannel: mailChannel(env),
          authSecretConfigured: Boolean(env && env.AUTH_SECRET),
          // 限频桶所依赖的客户端 IP 头来源（只报来源不报值）：'eo' | 'xff' | 'none'
          ipHeaderSource: clientIpSource(request),
        },
        200,
        storageHeader,
      )
    }

    if (path === '/api/admin/overview' && method === 'GET') {
      // Blob 强一致读对不存在/后端异常的键会抛 PagesBlobError（如 COS 502），
      // 统计面板应降级为部分数据而非整页 500
      const users = []
      let cursor = ''
      let storagePartial = false
      for (let i = 0; i < 20; i++) {
        const page = await kv
          .list({ prefix: 'user:', limit: 256, cursor })
          .catch(() => null)
        if (!page) {
          storagePartial = true
          break
        }
        const raws = await mapConcurrent(page.keys, 8, (k) =>
          kv.get(k.name).catch(() => {
            storagePartial = true
            return null
          }),
        )
        for (const raw of raws) {
          if (raw) {
            try {
              users.push(JSON.parse(raw))
            } catch {
              // 跳过损坏记录
            }
          }
        }
        if (page.complete || !page.cursor) break
        cursor = page.cursor
      }

      // 近 14 天注册增长
      const growth = []
      for (let i = 13; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)
        growth.push({
          date: d,
          count: users.filter((u) => (u.createdAt || '').slice(0, 10) === d).length,
        })
      }

      const date = today()
      let usageToday = 0
      let bonusToday = 0
      let activeTrialToday = 0
      const counters = await mapConcurrent(users, 8, async (u) => {
        const used = await getCounter(kv, `usage:${u.email}:${date}`).catch(() => {
          storagePartial = true
          return 0
        })
        const bonus = await getCounter(kv, `bonus:${u.email}:${date}`).catch(() => {
          storagePartial = true
          return 0
        })
        return { used, bonus }
      })
      for (const { used, bonus } of counters) {
        usageToday += used
        if (used > 0) activeTrialToday += 1
        bonusToday += bonus
      }

      // 今日访客统计（自建上报）：国家与一级页面分布
      const pvList = await kv.list({ prefix: `ana:pv:${date}:`, limit: 512 }).catch(() => {
        storagePartial = true
        return { keys: [] }
      })
      const pvEntries = await mapConcurrent(pvList.keys, 8, async (k) => ({
        name: k.name,
        n: await getCounter(kv, k.name).catch(() => 0),
      }))
      const countries = []
      const pages = []
      let pvTotal = 0
      for (const { name, n } of pvEntries) {
        const suffix = name.slice(`ana:pv:${date}:`.length)
        if (suffix.startsWith('p:')) pages.push({ path: suffix.slice(2), count: n })
        else if (suffix.startsWith('cc:')) countries.push({ cc: suffix.slice(3), count: n })
        else if (suffix === 'total') pvTotal += n
      }
      countries.sort((a, b) => b.count - a.count)
      pages.sort((a, b) => b.count - a.count)

      const reservations = await kv.list({ prefix: 'reserve:', limit: 256 }).catch(() => {
        storagePartial = true
        return { keys: [] }
      })
      const feedback = await kv.list({ prefix: 'fb:', limit: 256 }).catch(() => {
        storagePartial = true
        return { keys: [] }
      })

      return json(
        {
          totalUsers: users.length,
          growth,
          templateSyncUsers: users.filter((u) => (u.templateCount || 0) > 0).length,
          templateTotal: users.reduce((s, u) => s + (u.templateCount || 0), 0),
          usageToday,
          trialUsers: users.length,
          activeTrialToday,
          shareBonusToday: bonusToday,
          visitorsToday: {
            total: pvTotal,
            countries: countries.slice(0, 12),
            pages: pages.slice(0, 12),
          },
          reservationCount: reservations.keys.length,
          feedbackCount: feedback.keys.length,
          storage,
          ...(storagePartial ? { partial: true } : {}),
        },
        200,
        storageHeader,
      )
    }

    if (path === '/api/admin/users' && method === 'GET') {
      const cursor = url.searchParams.get('cursor') || ''
      const page = await kv.list({ prefix: 'user:', limit: 50, cursor })
      const users = []
      const raws = await mapConcurrent(page.keys, 8, (k) => kv.get(k.name))
      for (const raw of raws) {
        if (raw) {
          try {
            const u = JSON.parse(raw)
            // 白名单字段：绝不下发 passwordHash 等凭据材料
            users.push({
              email: u.email,
              createdAt: u.createdAt,
              lastLoginAt: u.lastLoginAt,
              loginCount: u.loginCount,
              templateCount: u.templateCount,
              proUntil: u.proUntil,
              teamUntil: u.teamUntil,
              inviteCount: u.inviteCount,
              invitedBy: u.invitedBy,
            })
          } catch {
            // 跳过损坏记录
          }
        }
      }
      return json(
        { users, cursor: page.complete ? null : page.cursor },
        200,
        storageHeader,
      )
    }

    if (path === '/api/admin/feedback' && method === 'GET') {
      const { items, truncated } = await readLatestArchive(kv, 'fb:', ADMIN_FEEDBACK_LATEST)
      return json({ items, truncated }, 200, storageHeader)
    }

    if (path === '/api/admin/reservations' && method === 'GET') {
      const { items, truncated } = await readLatestArchive(kv, 'reserve:', ADMIN_RESERVATIONS_LATEST)
      return json({ items, truncated }, 200, storageHeader)
    }

    // 兑换码批量生成（供卡网售卖）：明文仅在本次响应返回一次，服务端只存哈希与末 4 位掩码
    if (path === '/api/admin/codes' && method === 'POST') {
      const body = await readBody()
      const days = Number(body?.days)
      const count = Number(body?.count)
      const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 100) : ''
      if (!Number.isInteger(days) || days < 1 || days > REDEEM_DAYS_MAX) {
        return json({ error: `天数需为 1–${REDEEM_DAYS_MAX} 的整数` }, 400, storageHeader)
      }
      if (!Number.isInteger(count) || count < 1 || count > REDEEM_BATCH_MAX) {
        return json({ error: `数量需为 1–${REDEEM_BATCH_MAX} 的整数` }, 400, storageHeader)
      }
      const batch = `${Date.now()}-${randomToken36(6)}`
      const createdAt = new Date().toISOString()
      const codes = []
      const hashes = []
      const masked = []
      for (let i = 0; i < count; i++) {
        let code = randomRedeemCode()
        let key = await redeemKey(code)
        // 碰撞防御：已存在则重新生成（码空间 31^12，碰撞概率极低）
        while (await kv.get(key)) {
          code = randomRedeemCode()
          key = await redeemKey(code)
        }
        await kv.put(key, JSON.stringify({ days, batch, createdAt, note }))
        codes.push(code)
        hashes.push(key.slice('redeem:'.length))
        masked.push(maskRedeemCode(code))
      }
      await kv.put(
        `redeembatch:${batch}`,
        JSON.stringify({ batch, days, count, note, createdAt, hashes, masked }),
      )
      return json({ ok: true, batch, days, count, codes }, 200, storageHeader)
    }

    if (path === '/api/admin/codes' && method === 'GET') {
      const page = await kv.list({ prefix: 'redeembatch:', limit: 100 })
      const batches = []
      for (const k of page.keys) {
        const raw = await kv.get(k.name)
        if (!raw) continue
        try {
          const b = JSON.parse(raw)
          // 新批次存哈希；历史批次兼容明文 codes（同时兼容已被兑换迁移到哈希键的记录）
          const keys = Array.isArray(b.hashes)
            ? b.hashes.map((h) => `redeem:${h}`)
            : await Promise.all((b.codes || []).map((code) => redeemKey(code)))
          const records = await mapConcurrent(keys, 8, async (key, i) => {
            const rec = await kv.get(key)
            if (!rec && Array.isArray(b.codes)) return kv.get(`redeem:${b.codes[i]}`)
            return rec
          })
          let used = 0
          for (const rec of records) {
            if (rec) {
              try {
                if (JSON.parse(rec).usedBy) used += 1
              } catch {
                // 损坏记录计未使用
              }
            }
          }
          const { codes: legacyCodes, hashes: _hashes, ...rest } = b
          batches.push({
            ...rest,
            masked: Array.isArray(b.masked)
              ? b.masked
              : (legacyCodes || []).map((c) => maskRedeemCode(c)),
            legacyCodes: Array.isArray(legacyCodes) ? legacyCodes : undefined,
            used,
          })
        } catch {
          // 跳过损坏记录
        }
      }
      batches.reverse()
      return json({ batches }, 200, storageHeader)
    }

    if (path === '/api/admin/orders' && method === 'GET') {
      const { keys } = await listAllKeys(kv, 'payorder:', { pageLimit: 256, maxPages: 20 })
      const raws = await mapConcurrent(keys, 8, (k) => kv.get(k))
      const orders = []
      for (const raw of raws) {
        if (!raw) continue
        try {
          orders.push(JSON.parse(raw))
        } catch {
          // 跳过损坏记录
        }
      }
      orders.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      return json({ orders: orders.slice(0, 200) }, 200, storageHeader)
    }

    // 关闭未支付订单：先调网关确认关闭成功，再落本地状态
    if (path === '/api/admin/pay/close' && method === 'POST') {
      const body = await readBody()
      const order = body && body.orderNo ? await getPayOrder(kv, String(body.orderNo)) : null
      if (!order) return json({ error: '订单不存在' }, 404, storageHeader)
      if (order.status !== 'wait_pay') {
        return json({ error: '仅未支付订单可关闭', status: order.status }, 409, storageHeader)
      }
      let cfg
      try {
        cfg = await loadAlipayConfig(env, url.origin)
      } catch (e) {
        if (e instanceof AlipayConfigError) {
          return json({ error: '支付暂未开通', code: 'pay_not_configured' }, 503, storageHeader)
        }
        throw e
      }
      try {
        await alipayExec(cfg, 'alipay.trade.close', { out_trade_no: order.no })
      } catch (e) {
        if (e instanceof AlipayApiError) {
          return json({ error: '关单结果未知，请用订单查询核实后再试', detail: e.message }, 502, storageHeader)
        }
        throw e
      }
      order.status = 'closed'
      order.closedAt = new Date().toISOString()
      await putPayOrder(kv, order)
      return json({ ok: true, status: order.status }, 200, storageHeader)
    }

    // 退款：部分/全额；out_request_no 同一笔退款重试必须复用原编号
    if (path === '/api/admin/pay/refund' && method === 'POST') {
      const body = await readBody()
      const order = body && body.orderNo ? await getPayOrder(kv, String(body.orderNo)) : null
      if (!order) return json({ error: '订单不存在' }, 404, storageHeader)
      if (order.status !== 'paid' && order.status !== 'partial_refund') {
        return json({ error: '订单未支付，无法退款', status: order.status }, 409, storageHeader)
      }
      const orderAmount = normalizeAmount(order.amount)
      const amount = normalizeAmount(body && body.amount !== undefined ? body.amount : order.amount)
      const refundedFee = normalizeAmount(order.refundedFee || '0')
      if (!amount || Number(amount) <= 0) return json({ error: '退款金额不正确' }, 400, storageHeader)
      if (Number(refundedFee) + Number(amount) > Number(orderAmount) + 1e-9) {
        return json({ error: '累计退款金额不能超过订单实付金额' }, 400, storageHeader)
      }
      const refunds = Array.isArray(order.refunds) ? order.refunds : []
      const pending = refunds.find((r) => r.status === 'pending')
      const outRequestNo =
        (pending && pending.no) ||
        `RQ${Date.now().toString(36).toUpperCase()}${randomToken(6, HEX_ALPHABET).toUpperCase()}`
      const refundAmount = pending ? pending.amount : amount
      let cfg
      try {
        cfg = await loadAlipayConfig(env, url.origin)
      } catch (e) {
        if (e instanceof AlipayConfigError) {
          return json({ error: '支付暂未开通', code: 'pay_not_configured' }, 503, storageHeader)
        }
        throw e
      }
      let res
      try {
        res = await alipayExec(cfg, 'alipay.trade.refund', {
          out_trade_no: order.no,
          refund_amount: refundAmount,
          refund_reason: String((body && body.reason) || '用户申请退款').slice(0, 256),
          out_request_no: outRequestNo,
        })
      } catch (e) {
        if (e instanceof AlipayApiError) {
          // 结果未知：保留 pending 供退款查询确认，重试复用同一 out_request_no
          if (!pending) {
            order.refunds = [...refunds, { no: outRequestNo, amount: refundAmount, status: 'pending', at: new Date().toISOString() }]
            await putPayOrder(kv, order)
          }
          return json({ error: '退款结果未知，请先用退款查询确认状态再决定是否重试', outRequestNo, detail: e.message }, 502, storageHeader)
        }
        throw e
      }
      const rest = refunds.filter((r) => r.no !== outRequestNo)
      if (res.code === '10000' && res.fund_change === 'Y') {
        order.refunds = [...rest, { no: outRequestNo, amount: refundAmount, status: 'success', at: new Date().toISOString() }]
        const total = order.refunds.filter((r) => r.status === 'success').reduce((s, r) => s + Number(r.amount), 0)
        order.refundedFee = total.toFixed(2)
        order.status = Number(order.refundedFee) >= Number(orderAmount) ? 'refunded' : 'partial_refund'
        await putPayOrder(kv, order)
        return json({ ok: true, refundFee: res.refund_fee, refundedFee: order.refundedFee, status: order.status }, 200, storageHeader)
      }
      order.refunds = [...rest, { no: outRequestNo, amount: refundAmount, status: 'pending', at: new Date().toISOString() }]
      await putPayOrder(kv, order)
      return json({ ok: false, pending: true, outRequestNo, error: '退款结果待确认，请调用退款查询核实' }, 200, storageHeader)
    }

    // 退款查询：补偿确认 refund 结果，同时回填本地 pending 记录
    if (path === '/api/admin/pay/refund' && method === 'GET') {
      const no = (url.searchParams.get('no') || '').trim()
      const order = no ? await getPayOrder(kv, no) : null
      if (!order) return json({ error: '订单不存在' }, 404, storageHeader)
      const refunds = Array.isArray(order.refunds) ? order.refunds : []
      const target = refunds.find((r) => r.status === 'pending') || refunds[refunds.length - 1]
      if (!target) return json({ error: '该订单没有退款记录' }, 404, storageHeader)
      let cfg
      try {
        cfg = await loadAlipayConfig(env, url.origin)
      } catch (e) {
        if (e instanceof AlipayConfigError) {
          return json({ error: '支付暂未开通', code: 'pay_not_configured' }, 503, storageHeader)
        }
        throw e
      }
      let res
      try {
        res = await alipayExec(cfg, 'alipay.trade.fastpay.refund.query', {
          out_trade_no: order.no,
          out_request_no: target.no,
        })
      } catch (e) {
        if (e instanceof AlipayApiError) {
          return json({ error: '退款查询失败，请稍后再试', detail: e.message }, 502, storageHeader)
        }
        throw e
      }
      if (res.code === '10000' && res.refund_status === 'REFUND_SUCCESS' && target.status === 'pending') {
        order.refunds = refunds.map((r) => (r.no === target.no ? { ...r, status: 'success' } : r))
        const total = order.refunds.filter((r) => r.status === 'success').reduce((s, r) => s + Number(r.amount), 0)
        order.refundedFee = total.toFixed(2)
        if (Number(order.refundedFee) >= Number(normalizeAmount(order.amount))) order.status = 'refunded'
        else if (Number(order.refundedFee) > 0) order.status = 'partial_refund'
        await putPayOrder(kv, order)
      }
      return json(
        {
          ok: true,
          outRequestNo: target.no,
          refundStatus: res.refund_status || null,
          refundFee: res.refund_fee || null,
          refundedFee: order.refundedFee || '0.00',
          status: order.status,
        },
        200,
        storageHeader,
      )
    }

    if (path === '/api/admin/announcement') {
      if (method === 'GET') {
        const raw = await kv.get('announcement')
        let announcement = null
        if (raw) {
          try {
            announcement = JSON.parse(raw)
          } catch {
            announcement = null
          }
        }
        return json({ announcement }, 200, storageHeader)
      }
      if (method === 'PUT') {
        const body = await readBody()
        const text = typeof body?.text === 'string' ? body.text.trim() : ''
        const enabled = Boolean(body?.enabled)
        if (text.length > 500) return json({ error: '公告内容过长' }, 400, storageHeader)
        const announcement = { text, enabled, updatedAt: new Date().toISOString() }
        await kv.put('announcement', JSON.stringify(announcement))
        return json({ ok: true, announcement }, 200, storageHeader)
      }
      return json({ error: '请求方法不支持' }, 405, storageHeader)
    }
  }

  return json({ error: '接口不存在' }, 404, storageHeader)
}
