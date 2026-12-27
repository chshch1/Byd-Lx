import { NativeModules } from 'react-native'

const { VoiceModule } = NativeModules

export interface VoiceCommandParams {
  type: 'searchPlay' | 'player' | 'continuePlay' | 'openApp' | 'playFavorite'
  keyword?: string
  artist?: string
  playerAction?: string
}

export const consumePendingCommand = async(): Promise<VoiceCommandParams | null> => {
  try {
    const data: string | null = await VoiceModule.consumePendingCommand()
    if (!data) return null
    return JSON.parse(data) as VoiceCommandParams
  } catch (err: any) {
    console.log('consumePendingCommand error:', err?.message)
    return null
  }
}

export const clearPendingCommand = () => {
  try {
    VoiceModule.clearPendingCommand()
  } catch (err: any) {
    console.log('clearPendingCommand error:', err?.message)
  }
}

export const reportVoiceState = (playing: boolean, title: string, artist: string, positionMs?: number) => {
  try {
    if (positionMs != null && Number.isFinite(positionMs)) {
      VoiceModule.reportStateWithPosition(playing, title, artist, positionMs)
    } else {
      VoiceModule.reportState(playing, title, artist)
    }
  } catch (err: any) {
    console.log('reportVoiceState error:', err?.message)
  }
}

export const setVoiceTipEnabled = (enabled: boolean) => {
  try {
    VoiceModule.setTipEnabled(enabled)
  } catch (err: any) {
    console.log('setVoiceTipEnabled error:', err?.message)
  }
}

export const getVoiceTipEnabled = async(): Promise<boolean> => {
  try {
    return !!await VoiceModule.getTipEnabled()
  } catch (err: any) {
    console.log('getVoiceTipEnabled error:', err?.message)
    return true
  }
}

export const reregisterVoice = () => {
  try {
    VoiceModule.reregisterVoice()
  } catch (err: any) {
    console.log('reregisterVoice error:', err?.message)
  }
}