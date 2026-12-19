// 解析「可调用或字面量」配置值：函数就带 args 调用，否则直接取字面量；
// 结果为空（null / undefined）时再套 fallback。用于 region.weight/size/build、
// arct.usage、heap.display 这类「字段既可以是值也可以是 (…)=>值」的声明式数据。

export function resolveValue(value, args = [], fallback = undefined) {
  const result = typeof value === 'function' ? value(...args) : value
  return result ?? fallback
}
