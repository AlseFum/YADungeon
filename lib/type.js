// 基础类型谓词。只回答「是不是」，不做转换、不抛错、无副作用。
// 用于声明/配置的加载期校验，以及运行期「可调用或字面量」的分派判断。
// 约定：isObject 指非空、非数组的普通对象；isNonEmptyString 会 trim 后判空。

export const isString = (value) => typeof value === 'string'
export const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== ''
export const isFunction = (value) => typeof value === 'function'
export const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
export const isBoolean = (value) => typeof value === 'boolean'
export const isNumber = (value) => typeof value === 'number'
export const isPromise = (value) => value != null && typeof value.then === 'function'
