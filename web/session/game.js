// Web 会话门面：实现按职责拆在同目录模块里，这里保持原有导出名不变。
//
//   state.js       共享响应式状态、runtime、日志 / 提示、资源管理器
//   save.js        本地存档、存档摘要、冒险历史
//   quick-slots.js 快捷栏
//   run.js         动作执行与结束结算（act / checkEnd）
//   run-settings.js 选包与参数草稿、本局参数
//   content-ui.js  内容视图、插槽、等待式弹窗、主页数据
//   lifecycle.js   启动、开局、读档、屏幕 / 面板切换
//   debug.js       调试器查询与命令
export { assetManager, game, tracked, heroOf, itemOf, dismissToast } from './state.js'
export { saveNow, deleteSave } from './save.js'
export { act, checkEnd } from './run.js'
export { bindQuickSlot, defaultActionOf, openQuickPicker } from './quick-slots.js'
export {
  optionState, packCatalog, runSettings, previewSettings, saveRunSettings, currentSettings, updateRunOptions
} from './run-settings.js'
export { contentUI, viewContext, titleContent } from './content-ui.js'
export {
  boot, prepareNewRun, startRun, resumeRun, resolveSelect, cancelSelect, openPanel, closePanel, togglePanel,
  triggerQuickSlot, backToTitle, restart, itemName, describeItem
} from './lifecycle.js'
export {
  debugSnapshot, debugCatalog, debugTerrainNames, debugRooms, debugGoRoom, debugExecute, debugSpawnNearby,
  debugGiveItem, debugTeleport, debugApplyStatus, debugSetTerrain, debugTravel, debugHeal, debugGold,
  debugClearMobs, debugClearStatus, debugReveal
} from './debug.js'
