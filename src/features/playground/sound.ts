/* 云朵软捏捏的音效：Web Audio API 现场合成轻柔短音，不加载任何音频文件。
   默认关闭；只有用户主动开启后才创建 AudioContext。
   关闭时立即把主增益归零并挂起上下文，连续操作时限流并限制同时发声数。 */

type AudioContextConstructor = typeof AudioContext

let context: AudioContext | null = null
let masterGain: GainNode | null = null
let activeVoices = 0
let lastPressAt = 0
let lastReleaseAt = 0

const MAX_VOICES = 3
const MIN_PRESS_GAP = 70
const MIN_RELEASE_GAP = 110

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null
  const scope = window as typeof window & { webkitAudioContext?: AudioContextConstructor }
  return window.AudioContext ?? scope.webkitAudioContext ?? null
}

/* 在用户手势中调用：创建或恢复音频上下文。失败时返回 false，由调用方静默降级。 */
export function prepareSquishySound(): boolean {
  try {
    if (context && masterGain) {
      if (context.state === 'suspended') {
        void context.resume().catch(() => {})
      }
      return true
    }

    const Constructor = getAudioContextConstructor()
    if (!Constructor) return false

    const nextContext = new Constructor()
    const nextGain = nextContext.createGain()
    nextGain.gain.value = 0
    nextGain.connect(nextContext.destination)

    context = nextContext
    masterGain = nextGain
    activeVoices = 0
    lastPressAt = 0
    lastReleaseAt = 0

    if (nextContext.state === 'suspended') {
      void nextContext.resume().catch(() => {})
    }
    return true
  } catch {
    context = null
    masterGain = null
    return false
  }
}

/* 开启：主增益恢复并恢复播放；关闭：立刻归零并挂起，尾音也会被立即切断。 */
export function setSquishySoundEnabled(enabled: boolean): void {
  if (!context || !masterGain) return
  try {
    const now = context.currentTime
    masterGain.gain.cancelScheduledValues(now)
    // 直接写入 intrinsic value：关闭时同步归零，立即切断仍在播放的尾音。
    masterGain.gain.value = enabled ? 1 : 0
    if (enabled) {
      if (context.state === 'suspended') {
        void context.resume().catch(() => {})
      }
    } else if (context.state === 'running') {
      void context.suspend().catch(() => {})
    }
  } catch {
    /* 音频上下文异常不应影响云朵交互 */
  }
}

function reserveVoice(durationSeconds: number): AudioContext | null {
  if (!context || !masterGain || context.state === 'closed') return null
  if (activeVoices >= MAX_VOICES) return null
  activeVoices += 1
  window.setTimeout(() => {
    activeVoices = Math.max(0, activeVoices - 1)
  }, durationSeconds * 1000 + 60)
  return context
}

/* 按压音：一声很轻的低频下坠「软噗」，时长约 0.19 秒。 */
export function playSquishyPress(): void {
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (nowMs - lastPressAt < MIN_PRESS_GAP) return
  lastPressAt = nowMs

  const audio = reserveVoice(0.2)
  if (!audio || !masterGain) return
  try {
    const now = audio.currentTime

    const body = audio.createOscillator()
    const bodyGain = audio.createGain()
    body.type = 'sine'
    body.frequency.setValueAtTime(188, now)
    body.frequency.exponentialRampToValueAtTime(108, now + 0.16)
    bodyGain.gain.setValueAtTime(0.0001, now)
    bodyGain.gain.exponentialRampToValueAtTime(0.062, now + 0.028)
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.185)
    body.connect(bodyGain)
    bodyGain.connect(masterGain)
    body.start(now)
    body.stop(now + 0.2)

    // 一点更轻的泛音，让声音有一点软胶的绵密感。
    const air = audio.createOscillator()
    const airGain = audio.createGain()
    air.type = 'triangle'
    air.frequency.setValueAtTime(360, now)
    air.frequency.exponentialRampToValueAtTime(214, now + 0.12)
    airGain.gain.setValueAtTime(0.0001, now)
    airGain.gain.exponentialRampToValueAtTime(0.012, now + 0.02)
    airGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14)
    air.connect(airGain)
    airGain.connect(masterGain)
    air.start(now)
    air.stop(now + 0.16)
  } catch {
    /* 忽略单次发声失败 */
  }
}

/* 松开音：一声更轻的向上回弹，时长约 0.21 秒。 */
export function playSquishyRelease(): void {
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (nowMs - lastReleaseAt < MIN_RELEASE_GAP) return
  lastReleaseAt = nowMs

  const audio = reserveVoice(0.22)
  if (!audio || !masterGain) return
  try {
    const now = audio.currentTime
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(236, now)
    osc.frequency.exponentialRampToValueAtTime(332, now + 0.17)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.032, now + 0.035)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21)
    osc.connect(gain)
    gain.connect(masterGain)
    osc.start(now)
    osc.stop(now + 0.225)
  } catch {
    /* 忽略单次发声失败 */
  }
}

/* 组件卸载时调用：停止全部声音并释放音频上下文。 */
export function disposeSquishySound(): void {
  const current = context
  context = null
  masterGain = null
  activeVoices = 0
  if (!current || current.state === 'closed') return
  try {
    void current.close().catch(() => {})
  } catch {
    /* 已关闭或浏览器拒绝关闭时忽略 */
  }
}
