// 遍历数组、Map、Set 或对象：each(collection, (value, key) => {})。
// 顺序同 forEach：数组传 (元素, 下标)，对象传 (值, 键)，Map 传 (值, 键)，Set 的 key 与 value 相同。
// 其余非集合类型（数字、字符串、函数等）整体作为单个 value 传入，key 为 undefined。
// 回调返回 false 时提前停止；返回原集合，便于链式处理。null / undefined 原样返回。

export function each(collection, fn) {
  if (collection == null) return collection
  if (Array.isArray(collection)) {
    for (let i = 0; i < collection.length; i++) {
      if (fn(collection[i], i) === false) break
    }
    return collection
  }
  if (collection instanceof Map) {
    for (const [key, value] of collection) {
      if (fn(value, key) === false) break
    }
    return collection
  }
  if (collection instanceof Set) {
    for (const value of collection) {
      if (fn(value, value) === false) break
    }
    return collection
  }
  if (typeof collection === 'object') {
    for (const key of Object.keys(collection)) {
      if (fn(collection[key], key) === false) break
    }
    return collection
  }
  // 非集合类型：整体作为单个 value，key 为 undefined。
  return fn(collection, undefined)
}
