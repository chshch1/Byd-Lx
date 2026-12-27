import { memo, useCallback, useEffect, useRef, useState } from 'react'

import { View } from 'react-native'

import CheckBoxItem from '../../components/CheckBoxItem'
import InputItem from '../../components/InputItem'
import Button from '../../components/Button'
import Text from '@/components/common/Text'
import ConfirmAlert, { type ConfirmAlertType } from '@/components/common/ConfirmAlert'
import { useTheme } from '@/store/theme/hook'
import { useSettingValue } from '@/store/setting/hook'
import { updateSetting } from '@/core/common'
import { getWebdavSyncState } from '@/utils/data'
import { createStyle, toast } from '@/utils/tools'
import { exportToWebdav, importFromWebdav, restoreWebdavBackup, syncWebdav, testWebdav } from '@/plugins/sync/webdav'

const formatTime = (timestamp: number) => {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (num: number) => `${num}`.padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

type ConfirmType = 'export' | 'import' | 'restoreLocal' | 'restoreRemote'

const confirmCopy: Record<ConfirmType, { button: string, text: string }> = {
  export: {
    button: '导出',
    text: '将用本机的列表、自定义音源与「不喜欢」数据覆盖 WebDAV 上的 lx-music-data.json，远程原有内容会被替换（覆盖前会先在本机留一份备份）。',
  },
  import: {
    button: '导入',
    text: '将用 WebDAV 上的 lx-music-data.json 覆盖本机的列表、自定义音源与「不喜欢」数据，本机原有内容会被替换（覆盖前会先留一份备份）。',
  },
  restoreLocal: {
    button: '恢复本地',
    text: '将用上次同步前保存的本机备份覆盖当前本机数据，当前内容会被替换（恢复前会再留一份备份）。',
  },
  restoreRemote: {
    button: '恢复远程',
    text: '将用上次同步前抓取的 WebDAV 备份覆盖当前本机数据，当前内容会被替换（恢复前会再留一份备份）。',
  },
}

export default memo(() => {
  const theme = useTheme()
  const isEnable = useSettingValue('sync.webdav.enable')
  const url = useSettingValue('sync.webdav.url')
  const user = useSettingValue('sync.webdav.user')
  const password = useSettingValue('sync.webdav.password')
  const dir = useSettingValue('sync.webdav.dir')
  const [lastSyncTime, setLastSyncTime] = useState(0)
  const [busy, setBusy] = useState(false)
  const [confirmType, setConfirmType] = useState<ConfirmType>('export')
  const busyRef = useRef(false)
  const confirmRef = useRef<ConfirmAlertType>(null)

  const refreshLastSyncTime = useCallback(async() => {
    const state = await getWebdavSyncState()
    setLastSyncTime(state?.syncedAt ?? 0)
  }, [])

  useEffect(() => {
    void refreshLastSyncTime()
  }, [refreshLastSyncTime])

  const runAction = useCallback(async(action: () => Promise<string>, longTip = false) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      toast(await action(), longTip ? 'long' : 'short')
      await refreshLastSyncTime()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'long')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [refreshLastSyncTime])

  const handleSetEnable = useCallback((enable: boolean) => {
    updateSetting({ 'sync.webdav.enable': enable })
    if (enable) void runAction(async() => (await syncWebdav()).message)
  }, [runAction])

  const handleTest = useCallback(() => {
    void runAction(testWebdav, true)
  }, [runAction])

  const handleExport = useCallback(() => {
    setConfirmType('export')
    confirmRef.current?.setVisible(true)
  }, [])

  const handleImport = useCallback(() => {
    setConfirmType('import')
    confirmRef.current?.setVisible(true)
  }, [])

  const handleRestoreLocal = useCallback(() => {
    setConfirmType('restoreLocal')
    confirmRef.current?.setVisible(true)
  }, [])

  const handleRestoreRemote = useCallback(() => {
    setConfirmType('restoreRemote')
    confirmRef.current?.setVisible(true)
  }, [])

  const handleConfirm = useCallback(() => {
    confirmRef.current?.setVisible(false)
    switch (confirmType) {
      case 'export':
        void runAction(exportToWebdav)
        break
      case 'import':
        void runAction(importFromWebdav)
        break
      case 'restoreLocal':
        void runAction(async() => restoreWebdavBackup('local'))
        break
      case 'restoreRemote':
        void runAction(async() => restoreWebdavBackup('remote'))
        break
    }
  }, [confirmType, runAction])

  const handleUpdateUrl = useCallback((value: string) => {
    updateSetting({ 'sync.webdav.url': value.trim() })
  }, [])
  const handleUpdateUser = useCallback((value: string) => {
    updateSetting({ 'sync.webdav.user': value })
  }, [])
  const handleUpdatePassword = useCallback((value: string) => {
    updateSetting({ 'sync.webdav.password': value })
  }, [])
  const handleUpdateDir = useCallback((value: string) => {
    updateSetting({ 'sync.webdav.dir': value.trim() })
  }, [])

  return (
    <View style={styles.container}>
      <CheckBoxItem
        check={isEnable}
        label="启用同步"
        onChange={handleSetEnable} />
      <Text style={styles.tip} size={12} color={theme['c-500']}>
        把列表、自定义音源（含脚本正文）与「不喜欢」数据存成一个 JSON 文件放在 WebDAV 上，多台设备通过它同步；「导出」用本机数据覆盖远程，「导入」用远程数据覆盖本机。
      </Text>
      <View style={styles.inputs}>
        <View style={styles.row}>
          <InputItem
            containerStyle={styles.colLeft}
            inputStyle={styles.inputFull}
            value={url}
            label="地址"
            placeholder="https://dav.jianguoyun.com/dav/"
            inputMode="url"
            onChanged={(value) => { handleUpdateUrl(value) }} />
          <InputItem
            containerStyle={styles.colRight}
            inputStyle={styles.inputFull}
            value={dir}
            label="远程目录"
            placeholder="lx-music"
            onChanged={(value) => { handleUpdateDir(value) }} />
        </View>
        <View style={styles.row}>
          <InputItem
            containerStyle={styles.colLeft}
            inputStyle={styles.inputFull}
            value={user}
            label="用户名"
            placeholder="WebDAV 账号（坚果云填登录邮箱）"
            onChanged={(value) => { handleUpdateUser(value) }} />
          <InputItem
            containerStyle={styles.colRight}
            inputStyle={styles.inputFull}
            value={password}
            label="密码"
            placeholder="WebDAV 密码（坚果云填应用密码）"
            secureTextEntry
            onChanged={(value) => { handleUpdatePassword(value) }} />
        </View>
      </View>
      <View style={styles.btnRow}>
        <Button onPress={handleTest} disabled={busy}>测试</Button>
        <Button onPress={handleExport} disabled={busy}>导出</Button>
        <Button onPress={handleImport} disabled={busy}>导入</Button>
        <Button onPress={handleRestoreLocal} disabled={busy}>恢复本地</Button>
        <Button onPress={handleRestoreRemote} disabled={busy}>恢复远程</Button>
      </View>
      <Text style={styles.status} size={12} color={theme['c-500']}>
        {busy ? '正在处理…' : lastSyncTime ? `上次同步：${formatTime(lastSyncTime)}` : '尚未同步'}
      </Text>
      <ConfirmAlert
        ref={confirmRef}
        confirmText={confirmCopy[confirmType].button}
        onConfirm={handleConfirm}>
        <Text>{confirmCopy[confirmType].text}</Text>
      </ConfirmAlert>
    </View>
  )
})

const styles = createStyle({
  container: {
    marginTop: 12,
  },
  tip: {
    marginTop: 5,
    marginLeft: 25,
    lineHeight: 16,
  },
  inputs: {
    marginTop: 8,
  },
  row: {
    flexDirection: 'row',
  },
  colLeft: {
    flex: 1,
    paddingLeft: 25,
    paddingRight: 5,
    marginBottom: 15,
  },
  colRight: {
    flex: 1,
    paddingLeft: 5,
    paddingRight: 15,
    marginBottom: 15,
  },
  inputFull: {
    maxWidth: '100%',
  },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 10,
    marginLeft: 25,
  },
  status: {
    marginTop: 8,
    marginLeft: 25,
  },
})
