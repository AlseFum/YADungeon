/*
  assemble({ app, onWarn }) 由宿主提供能力。onWarn(message) 接收装配警告。
  installJsonPack(json, { trustedKeys, approve }) 在装配前单独调用，不把授权交给内容包。
  trustedKeys: Map<string, CryptoKey>；approve({ id, signatureSource, digest, hookFactory }): boolean | Promise<boolean>。
  app.log(text): void
  app.ended(ending): void —— 结算事件完成后的宿主通知。
  app.loadLevel(key): Promise<PausedLevel> —— world.levels[key] 为 null 时按需读回。
  启用此端口后直接调用 stairs / travel 动作也需 await。
  app.modal({ view, props? }): Promise<Answer> —— 等待一次回答，不重入 command。
  app.select({ kind, title?, from?, allowed?, options?, ... }): Promise<Answer>
  Answer = { ok: true, value } | { ok: false, reason: 'cancel' }
  成功时 value 不能为 null / undefined。内置内容用 cell 请求整数格索引。
  KIND 列出约定名称，保留宿主扩展其他非空字符串的能力。
*/
export const KIND = Object.freeze({
  OPTION: 'option', CELL: 'cell', ITEM: 'item', ENTITY: 'entity', CHAR: 'char'
})

// 事件队列由一个播放器消费，取走后即清空。
export { vfxTake } from '../runtime/vfxqueue.js'
