// 固定形状记录的写入守卫：写未声明的字符串字段直接抛错；生产构建里不包 Proxy，写入照常生效。
// createGuard(strict) -> (fields, label) -> (source) -> source
// guardFields：按构建模式选好的版本，engine 里只用它。

// 真正的编译期只有 web 产物；node（bot / 测试）没有编译步骤，缺省回到严格模式。
const STRICT = import.meta.env?.DEV ?? true

export function createGuard(strict) {
  if (!strict) return () => (source) => source
  return (fields, label = 'object') => {
    const allowed = new Set(fields)
    return (source) => new Proxy(source, {
      set(target, key, value) {
        if (typeof key === 'string' && !allowed.has(key)) {
          throw new Error(`[${label}] set undeclared field: ${key}`)
        }
        target[key] = value
        return true
      }
    })
  }
}

export const guardFields = createGuard(STRICT)
