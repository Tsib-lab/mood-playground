import { useReducer } from 'react'
import {
  DEFAULT_COLOR,
  MAX_WORRY_LENGTH,
  type BalloonColor,
  type ReleaseTool,
  type Step,
} from './types'

/**
 * 烦恼文本只存在于这里的 reducer state 中：
 * 不写 LocalStorage / SessionStorage / IndexedDB，不进 URL、不进标题、不打日志。
 * 释放（POP）与重置（RESET）在 reducer 内同步清空，页面卸载时随组件一起销毁。
 */
interface LetItGoState {
  step: Step
  worry: string
  color: BalloonColor
  tool: ReleaseTool | null
}

type LetItGoAction =
  | { type: 'SET_WORRY'; value: string }
  | { type: 'GO_PREPARE' }
  | { type: 'BACK_TO_WRITE' }
  | { type: 'SET_COLOR'; value: BalloonColor }
  | { type: 'ARM'; tool: ReleaseTool }
  | { type: 'BACK_TO_PREPARE' }
  | { type: 'POP' }
  | { type: 'RESET' }

const initialState: LetItGoState = {
  step: 'write',
  worry: '',
  color: DEFAULT_COLOR,
  tool: null,
}

function reducer(state: LetItGoState, action: LetItGoAction): LetItGoState {
  switch (action.type) {
    case 'SET_WORRY':
      return {
        ...state,
        worry: action.value.slice(0, MAX_WORRY_LENGTH),
      }
    case 'GO_PREPARE':
      if (!state.worry.trim()) return state
      return { ...state, step: 'prepare' }
    case 'BACK_TO_WRITE':
      return { ...state, step: 'write', tool: null }
    case 'SET_COLOR':
      return { ...state, color: action.value }
    case 'ARM':
      if (state.step !== 'prepare') return state
      return { ...state, tool: action.tool, step: 'release' }
    case 'BACK_TO_PREPARE':
      return { ...state, step: 'prepare', tool: null }
    case 'POP':
      // 释放与清空同一帧完成：不存在「气球已破、文字还在状态里」的中间态。
      if (state.step !== 'release' || !state.tool) return state
      return { ...state, step: 'result', worry: '' }
    case 'RESET':
      return initialState
    default:
      return state
  }
}

export function useLetItGo() {
  const [state, dispatch] = useReducer(reducer, initialState)

  return {
    ...state,
    setWorry: (value: string) => dispatch({ type: 'SET_WORRY', value }),
    goPrepare: () => dispatch({ type: 'GO_PREPARE' }),
    backToWrite: () => dispatch({ type: 'BACK_TO_WRITE' }),
    setColor: (value: BalloonColor) => dispatch({ type: 'SET_COLOR', value }),
    arm: (tool: ReleaseTool) => dispatch({ type: 'ARM', tool }),
    backToPrepare: () => dispatch({ type: 'BACK_TO_PREPARE' }),
    pop: () => dispatch({ type: 'POP' }),
    reset: () => dispatch({ type: 'RESET' }),
  }
}
