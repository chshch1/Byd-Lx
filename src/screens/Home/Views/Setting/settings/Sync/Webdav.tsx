import { memo, useCallback, useEffect, useRef, useState } from 'react'

import { View } from 'react-native'

import CheckBoxItem from '../../components/CheckBoxItem'
import InputItem from '../../components/InputItem'
import Button from '../../components/Button'
import Text from '@/components/common/Text'
import { useTheme } from '@/store/theme/hook'
import { useSettingValue } from '@/store/setting/hook'
import { updateSetting } from '@/core/common'
import { getWebdavSyncState } from '@/utils/data'
import { createStyle, toast } from '@/utils/tools'
import { restoreWebdavBackup, syncWebdav, testWebdav } from '@/plugins/sync/webdav'

const formatTime = (timestamp: number) => {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (num: number) => `${num}`.padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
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
  const busyRef = useRef(false)

  useEffect(() => {
    void getWebdavSyncState().then(state => {
      setLastSyncTime(state?.syncedAt ?? 0)
    })
  }, [])

  const handleSetEnable = useCallback((enable: boolean) => {
    // WebDAV 与自建同步服务互斥，避免两个同步同时改写列表
    updateSetting({
      'sync.webdav.enable': enable,
      ...(enable ? { 'sync.enable': false } : {}),
    })
    if (enable) {
      void (async() => {
        try {
          const result = await syncWebdav()
          if (result.action != 'none') toast(result.message)
          const state = await getWebdavSyncState()
          setLastSyncTime(state?.syncedAt ?? 0)
        } catch (err) {
          toast(err instanceof Error ? err.message : String(err))
        }
      })()
    }
  }, [])

  const handleRunSync = useCallback(async() => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const result = await syncWebdav()
      toast(result.message)
      const state = await getWebdavSyncState()
      setLastSyncTime(state?.syncedAt ?? 0)
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'long')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  const handleTest = useCallback(async() => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      toast(await testWebdav())
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'long')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  const handleRestore = useCallback(async(kind: 'local' | 'remote') => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      toast(await restoreWebdavBackup(kind))
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'long')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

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
        label="使用 WebDAV 同步"
        onChange={handleSetEnable} />
      <Text style={styles.tip} size={12} color={theme['c-500']}>
        把列表与「不喜欢」数据存成一个 JSON 文件放在 WebDAV 上，多台设备通过它同步。与上面的自建同步服务二选一。
      </Text>
      <View style={styles.inputs}>
        <InputItem
          value={url}
          label="地址"
          placeholder="https://dav.jianguoyun.com/dav/"
          inputMode="url"
          onChanged={(value) => { handleUpdateUrl(value) }} />
        <InputItem
          value={user}
          label="用户名"
          placeholder="WebDAV 账号（坚果云填登录邮箱）"
          onChanged={(value) => { handleUpdateUser(value) }} />
        <InputItem
          value={password}
          label="密码"
          placeholder="WebDAV 密码（坚果云填应用密码）"
          secureTextEntry
          onChanged={(value) => { handleUpdatePassword(value) }} />
        <InputItem
          value={dir}
          label="远程目录"
          placeholder="lx-music"
          onChanged={(value) => { handleUpdateDir(value) }} />
      </View>
      <View style={styles.btnRow}>
        <Button onPress={handleTest} disabled={busy}>测试连接</Button>
        <Button onPress={handleRunSync} disabled={busy}>立即同步</Button>
      </View>
      <Text style={styles.status} size={12} color={theme['c-500']}>
        {busy ? '正在处理…' : lastSyncTime ? `上次同步：${formatTime(lastSyncTime)}` : '尚未同步'}
      </Text>
      <View style={styles.btnRow}>
        <Button onPress={() => { void handleRestore('local') }} disabled={busy}>恢复同步前的本机数据</Button>
        <Button onPress={() => { void handleRestore('remote') }} disabled={busy}>恢复同步前的 WebDAV 数据</Button>
      </View>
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
