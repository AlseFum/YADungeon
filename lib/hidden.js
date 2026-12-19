// 挂载非枚举的运行时字段：不进 dump / JSON，也不参与对象枚举。
// define_hidden(target, name, value, { writable }) -> value

export function define_hidden(target, name, value, { writable = true } = {}) {
  Object.defineProperty(target, name, {
    value,
    enumerable: false,
    configurable: true,
    writable
  })
  return value
}
