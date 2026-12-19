/*
  runtime.command({ type, ...payload }): Promise<CommandResult>
  CommandResult = { status: 'completed' | 'rejected', reason: string | null, result?: any, turn?: TurnResult }
  TurnResult = { cost: number, gameOver: boolean, win: boolean }
  这里只列消耗玩家回合的命令。工具和内容扩展仍可按名字调用。
  拒绝原因可以是通用码，也可以是规则返回的具体提示。带惩罚的 rejected 也返回 turn。
*/
export const COMMAND = Object.freeze({
  MOVE: 'move', ATTACK: 'attack', TALK: 'talk', USE: 'use',
  PICKUP: 'pickup', DROP: 'drop', STAIRS: 'stairs', WAIT: 'wait'
})

export const REASON = Object.freeze({
  GAME_ENDED: 'game-ended', UNKNOWN_COMMAND: 'unknown-command', INVALID_ACTION: 'invalid-action',
  CANCEL: 'cancel', NO_TARGET: 'no-target', OUT_OF_RANGE: 'out-of-range'
})
