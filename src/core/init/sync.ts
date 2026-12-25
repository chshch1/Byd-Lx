import { connectServer } from '@/plugins/sync'
import { syncWebdav } from '@/plugins/sync/webdav'
import { updateSetting } from '@/core/common'
import { getSyncHost } from '@/plugins/sync/data'
import log from '@/plugins/sync/log'


const initWebdav = (setting: LX.AppSetting) => {
  if (!setting['sync.webdav.enable']) return
  if (!(setting['sync.webdav.url'] || '').trim()) {
    updateSetting({ 'sync.webdav.enable': false })
    return
  }
  // 等界面就绪，避免冲突弹窗在启动阶段弹不出来
  setTimeout(() => {
    void syncWebdav().catch((err: Error) => {
      log.error(`[webdav] startup sync failed: ${err.message}`)
    })
  }, 5000)
}

export default async(setting: LX.AppSetting) => {
  initWebdav(setting)
  if (!setting['sync.enable']) return

  const host = await getSyncHost()
  // console.log(host)
  if (!host) {
    updateSetting({ 'sync.enable': false })
    return
  }
  void connectServer(host)
}
