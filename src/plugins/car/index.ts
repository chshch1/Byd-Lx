import TrackPlayer, { State } from 'react-native-track-player'
import { NativeEventEmitter, NativeModules } from 'react-native'
import { play, pause, playNext, playPrev, stop } from '@/core/player/player'
import { log } from '@/utils/log'

const { CarMediaModule } = NativeModules

export type CarAction = 'play' | 'pause' | 'play_pause' | 'next' | 'prev' | 'stop'

const emitter = CarMediaModule ? new NativeEventEmitter(CarMediaModule) : null

const isPlaying = async() => {
  try {
    const state = await TrackPlayer.getState()
    return state == State.Playing || state == State.Buffering
  } catch {
    return false
  }
}

export const handleCarAction = async(action: CarAction | string) => {
  log.info('[car] media action:', action)
  try {
    switch (action) {
      case 'play':
        play()
        break
      case 'pause':
        await pause()
        break
      case 'play_pause':
        if (await isPlaying()) await pause()
        else play()
        break
      case 'next':
        await playNext()
        break
      case 'prev':
        await playPrev()
        break
      case 'stop':
        await stop()
        break
      default:
        log.info('[car] unknown action:', action)
    }
  } catch (err: any) {
    log.error('[car] handle action failed:', err?.message ?? err)
  }
}

// 车机按下方向盘按键时，如果 app 已被拉起但会话尚未就绪，走这里兜底
let isInited = false
export const initCarMedia = async() => {
  if (!CarMediaModule || isInited) return
  isInited = true

  emitter!.addListener('CarMediaKey', ({ action }: { action: CarAction }) => {
    void handleCarAction(action)
  })

  const pending: string | null = await CarMediaModule.getPendingAction()
  if (pending) {
    await CarMediaModule.clearPendingAction()
    void handleCarAction(pending)
  }
}
