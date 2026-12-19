// 展示名解析：实例 / arct / 带 display 的对象都能取到名字。
// 实例的 display 走原型落到 arct，所以不用先取出 arct。
// label(ownerOrArct: Entity | Arct | null): string
export function label(ownerOrArct) {
  return ownerOrArct?.display?.name ?? ownerOrArct?.name ?? ownerOrArct?.kind ?? '?'
}
