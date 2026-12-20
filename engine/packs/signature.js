// JSON 包的 JS 工厂授权。调用方保证 spec 是已校验、深冻结的纯 JSON 快照。
// 预检只拦截常见误用，不是沙箱；签名只证明来源，不限制脚本的执行能力。
const encoder = new TextEncoder()

// 对象键按 UTF-16 顺序排列；数组保序。直接拼接键值对，避免整数键被再次重排。
const canonical = value => {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('签名数据包含非有限数值')
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const pairs = Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`)
  return `{${pairs.join(',')}}`
}

// factoryMessage(spec, name): Uint8Array —— 签名覆盖工厂名和整包，仅排除各工厂的签名字段。
export function factoryMessage(spec, name) {
  if (!Object.hasOwn(spec.hookFactory, name)) throw new TypeError(`未知工厂：${name}`)
  const hookFactory = Object.fromEntries(Object.entries(spec.hookFactory).map(([key, row]) => {
    const { signature, ...rest } = row
    return [key, rest]
  }))
  return encoder.encode(canonical(['yadungeon.hookFactory.v1', name, { ...spec, hookFactory }]))
}

const digestOf = async (subtle, spec) => {
  const hash = await subtle.digest('SHA-256', encoder.encode(canonical(spec)))
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

// 扫描整段源码（含字符串、注释）；不解释源码，也不执行工厂。
const forbidden = [
  /\b(?:window|document|globalThis|global|location|navigator|history|opener)\b/i,
  /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|WebTransport|RTCPeerConnection|sendBeacon|Image|Audio)\b/i,
  /\b(?:localStorage|sessionStorage|indexedDB|caches|cookie|Worker|SharedWorker|serviceWorker|BroadcastChannel|postMessage)\b/i,
  /\b(?:requestAnimationFrame|requestIdleCallback|setTimeout|setInterval|setImmediate|queueMicrotask)\b/i,
  /\b(?:eval|Function|AsyncFunction|GeneratorFunction|import|require|process|WebAssembly|__proto__|prototype|constructor)\b/
]

const verify = async (subtle, key, signature, message) => {
  // Ed25519 签名为 64 字节，标准 Base64 编码末尾有两个填充符。
  if (!/^[A-Za-z0-9+/]{86}==$/.test(signature)) return false
  const binary = atob(signature)
  if (btoa(binary) !== signature) return false
  const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0))
  return subtle.verify('Ed25519', key, bytes, message)
}

// authorizeFactories(spec, options): Promise<void> —— 必须在构造任何 JS 工厂之前完成。
export const authorizeFactories = async (spec, { trustedKeys = new Map(), approve } = {}) => {
  const { id, signatureSource, hookFactory } = spec
  const entries = Object.entries(hookFactory ?? {})
  if (!entries.length) return
  for (const [name, { handler }] of entries) {
    for (const pattern of forbidden) {
      const match = pattern.exec(handler)
      if (match) throw new Error(`${id}.hookFactory.${name}：危险关键词 ${match[0]}`)
    }
  }

  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error(`${id}：缺少 Web Crypto，无法验证 JS 工厂`)
  const known = signatureSource != null && trustedKeys.has(signatureSource)
  let needsApproval = !known
  if (known) {
    const key = trustedKeys.get(signatureSource)
    for (const [name, { signature }] of entries) {
      if (signature === undefined) {
        needsApproval = true
        continue
      }
      if (!await verify(subtle, key, signature, factoryMessage(spec, name))) {
        throw new Error(`${id}.hookFactory.${name}：签名验证失败`)
      }
    }
  }
  if (!needsApproval) return
  const digest = await digestOf(subtle, spec)
  if (await approve?.({ id, signatureSource, digest, hookFactory }) !== true) {
    throw new Error(`${id}：未授权执行 JS 工厂`)
  }
}
