import { syncWebdav } from '@/plugins/sync/webdav'
import { updateSetting } from '@/core/common'
import log from '@/plugins/sync/log'


export default async(setting: LX.AppSetting) => {
  // 自建同步服务已移除，只剩 WebDAV 同步
  if (setting['sync.enable']) updateSetting({ 'sync.enable': false })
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
