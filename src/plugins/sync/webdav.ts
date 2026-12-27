import { btoa } from 'react-native-quick-base64'

import settingState from '@/store/setting/state'
import {
  setWebdavRemoteBackup,
  setWebdavSyncState,
  getWebdavSyncState,
  getWebdavRemoteBackup,
  getUserApiList,
  getUserApiSyncData,
  setUserApiSyncData,
  type UserApiSyncData,
} from '@/utils/data'
import { setUserApiList, setUserApi } from '@/core/userApi'
import { toMD5 } from '@/utils/tools'
import { getLocalListData, setLocalListData } from './listEvent'
import { getLocalDislikeData, setLocalDislikeData } from './dislikeEvent'
import log from './log'

const FILE_NAME = 'lx-music-data.json'
const REQUEST_TIMEOUT = 30000
const APP_NAME = 'BydLX'

export interface WebdavData {
  list: LX.Sync.List.ListData
  dislike: LX.Dislike.DislikeRules
  // 自定义音源（列表 + 脚本正文）：老版本远端文件没有这段，读到时按空处理
  userApi?: UserApiSyncData
}

export interface WebdavPayload {
  version: number
  app: string
  updatedAt: number
  md5: string
  data: WebdavData
}

interface WebdavConfig {
  baseUrl: string
  dirSegments: string[]
  fileUrl: string
  auth?: string
}

export type WebdavSyncAction = 'none' | 'upload' | 'download' | 'merge' | 'cancel'

export interface WebdavSyncResult {
  action: WebdavSyncAction
  message: string
}

const createHttpError = (status: number) => {
  switch (status) {
    case 401:
    case 403:
      return new Error('WebDAV 账号或密码错误（坚果云请填应用密码）')
    case 404:
      return new Error('WebDAV 上找不到数据文件')
    case 405:
      return new Error('WebDAV 服务器不允许该操作（可能不支持 PUT/MKCOL）')
    case 409:
      return new Error('WebDAV 目录不存在，且服务器不支持自动创建')
    case 423:
      return new Error('WebDAV 文件被锁定，请稍后重试')
    default:
      return new Error(`WebDAV 请求失败（HTTP ${status}）`)
  }
}

export const getWebdavConfig = (): WebdavConfig => {
  const setting = settingState.setting
  const url = (setting['sync.webdav.url'] || '').trim()
  if (!url) throw new Error('请先填写 WebDAV 地址')
  if (!/^https?:\/\//i.test(url)) throw new Error('WebDAV 地址需要以 http:// 或 https:// 开头')
  const baseUrl = url.endsWith('/') ? url : `${url}/`
  const dir = (setting['sync.webdav.dir'] || '').trim().replace(/^\/+|\/+$/g, '')
  const dirSegments = dir ? dir.split('/').filter(Boolean) : []
  const fileUrl = baseUrl + dirSegments.map(encodeURIComponent).join('/') + (dirSegments.length ? '/' : '') + FILE_NAME
  const user = setting['sync.webdav.user'] || ''
  const password = setting['sync.webdav.password'] || ''
  let auth: string | undefined
  if (user) {
    try {
      auth = `Basic ${btoa(`${user}:${password}`)}`
    } catch {
      auth = `Basic ${btoa(`${encodeURIComponent(user)}:${encodeURIComponent(password)}`)}`
    }
  }
  return { baseUrl, dirSegments, fileUrl, auth }
}

const request = async(cfg: WebdavConfig, method: string, url: string, body?: string, headers?: Record<string, string>) => {
  const abortController = typeof AbortController == 'function' ? new AbortController() : null
  const timeout = setTimeout(() => {
    try {
      abortController?.abort()
    } catch {}
  }, REQUEST_TIMEOUT)
  try {
    return await fetch(url, {
      method,
      headers: {
        ...(cfg.auth ? { Authorization: cfg.auth } : {}),
        ...headers,
      },
      body,
      // RN 部分版本忽略 signal，超时由上面的 abort 尽量兜底
      signal: abortController ? abortController.signal : undefined,
    })
  } catch (err: any) {
    if (err?.name == 'AbortError') throw new Error('WebDAV 请求超时，请检查网络或服务地址')
    throw new Error(`无法连接 WebDAV：${err?.message || 'network error'}`)
  } finally {
    clearTimeout(timeout)
  }
}

const ensureDirs = async(cfg: WebdavConfig) => {
  let path = cfg.baseUrl
  for (const segment of cfg.dirSegments) {
    path += `${encodeURIComponent(segment)}/`
    const res = await request(cfg, 'MKCOL', path)
    // 201 新建成功；405/301/302 已存在；409 由服务端判定已存在或父级缺失
    if (![200, 201, 301, 302, 405, 409].includes(res.status)) throw createHttpError(res.status)
  }
}

const normalizeListData = (data: LX.Sync.List.ListData): LX.Sync.List.ListData => ({
  defaultList: data.defaultList,
  loveList: data.loveList,
  userList: data.userList.map(list => ({
    id: list.id,
    name: list.name,
    source: list.source,
    sourceListId: list.sourceListId,
    locationUpdateTime: list.locationUpdateTime ?? 0,
    list: list.list,
  })),
})

const normalizeUserApiData = (data?: UserApiSyncData): UserApiSyncData => {
  const list = (data?.list ?? []).map(info => {
    const target = { ...info } as LX.UserApi.UserApiInfo & { script?: string }
    delete target.script
    return target
  })
  const sourceScripts = data?.scripts ?? {}
  const scripts: Record<string, string> = {}
  // 按列表顺序重建脚本表，保证同样的数据算出同样的 md5
  for (const info of list) scripts[info.id] = sourceScripts[info.id] ?? ''
  return { list, scripts }
}

const serializeData = (data: WebdavData) => JSON.stringify({
  list: normalizeListData(data.list),
  dislike: data.dislike ?? '',
  userApi: normalizeUserApiData(data.userApi),
})

const getMd5 = (data: WebdavData) => toMD5(serializeData(data))

export const collectLocalData = async(): Promise<WebdavData> => {
  const [list, dislike, userApi] = await Promise.all([
    getLocalListData(),
    getLocalDislikeData(),
    getUserApiSyncData().catch(() => ({ list: [], scripts: {} })),
  ])
  return { list, dislike, userApi }
}

// 音源换了一批之后要让界面与原生脚本引擎跟上：
// 更新列表并把当前选中的音源重新加载一次，不然得重启应用才生效
const reloadUserApi = async() => {
  try {
    const list = await getUserApiList()
    setUserApiList(list)
    const active = settingState.setting['common.apiSource']
    if (active?.startsWith('user_api_') && list.some(api => api.id == active)) {
      await setUserApi(active)
    }
  } catch (err: any) {
    log.error(`[webdav] reload user api error: ${err?.message}`)
  }
}

const applyRemoteData = async(data: WebdavData) => {
  await setLocalListData(data.list)
  await setLocalDislikeData(data.dislike ?? '')
  // 远端文件来自老版本时没有音源这一段，这时不要去动本机音源
  const userApi = normalizeUserApiData(data.userApi)
  if (userApi.list.length) {
    await setUserApiSyncData(userApi)
    await reloadUserApi()
  }
}

const isLocalEmpty = (data: WebdavData) => {
  const list = data.list
  return !list.defaultList.length && !list.loveList.length && !list.userList.length &&
    !(data.dislike || '').trim() &&
    !(data.userApi?.list.length)
}

const pullRemote = async(cfg: WebdavConfig) => {
  const res = await request(cfg, 'GET', cfg.fileUrl)
  if (res.status == 404) return null
  if (!res.ok) throw createHttpError(res.status)
  const text = await res.text()
  if (!text.trim()) return null
  let payload: WebdavPayload
  try {
    payload = JSON.parse(text) as WebdavPayload
  } catch {
    throw new Error('WebDAV 上的数据文件不是有效 JSON，已中止同步')
  }
  if (!payload?.data?.list) throw new Error('WebDAV 上的数据文件格式不正确，已中止同步')
  return { payload, text }
}

const pushRemote = async(cfg: WebdavConfig, data: WebdavData) => {
  const md5 = getMd5(data)
  const payload: WebdavPayload = {
    version: 1,
    app: APP_NAME,
    updatedAt: Date.now(),
    md5,
    data,
  }
  const res = await request(cfg, 'PUT', cfg.fileUrl, JSON.stringify(payload), { 'Content-Type': 'application/json' })
  if (!res.ok) throw createHttpError(res.status)
  await setWebdavSyncState({ md5, updatedAt: payload.updatedAt, syncedAt: Date.now() })
  return payload
}

// keepRemote：本次只备份本机数据时，把上一次的远端备份原样保留，
// 否则「恢复本地」会把远端备份清空，之后「恢复远程」就永久没有内容了
const saveBackup = async(local: WebdavData, remote: { payload: WebdavPayload, text: string } | null, keepRemote?: { text: string, md5: string, updatedAt: number } | null) => {
  try {
    await setWebdavRemoteBackup({
      savedAt: Date.now(),
      updatedAt: remote?.payload.updatedAt ?? keepRemote?.updatedAt ?? 0,
      md5: remote?.payload.md5 ?? keepRemote?.md5 ?? '',
      text: remote?.text ?? keepRemote?.text ?? '',
      localText: JSON.stringify({ version: 1, updatedAt: Date.now(), md5: getMd5(local), data: local }),
      localMd5: getMd5(local),
    })
  } catch (err: any) {
    log.error(`webdav backup error: ${err?.message}`)
  }
}

const musicKey = (music: LX.Music.MusicInfo) => `${music.source}_${music.id}`

const mergeMusicList = (base: LX.Music.MusicInfo[], other: LX.Music.MusicInfo[]) => {
  const exists = new Set(base.map(musicKey))
  const added = other.filter(m => !exists.has(musicKey(m)))
  return added.length ? [...base, ...added] : base
}

const mergeUserLists = (base: LX.Sync.List.ListData['userList'], other: LX.Sync.List.ListData['userList']) => {
  const result = base.map(list => ({ ...list, list: [...list.list] }))
  const indexMap = new Map<string, number>()
  result.forEach((list, index) => indexMap.set(list.id, index))
  for (const otherList of other) {
    const index = indexMap.get(otherList.id)
    if (index == null) {
      result.push({ ...otherList, list: [...otherList.list] })
      continue
    }
    const target = result[index]
    target.list = mergeMusicList(target.list, otherList.list)
    // 歌单名、来源以最近修改过的一方为准
    if ((otherList.locationUpdateTime ?? 0) > (target.locationUpdateTime ?? 0)) {
      target.name = otherList.name
      target.source = otherList.source
      target.sourceListId = otherList.sourceListId
      target.locationUpdateTime = otherList.locationUpdateTime
    }
  }
  return result
}

const mergeDislike = (base: LX.Dislike.DislikeRules, other: LX.Dislike.DislikeRules) => {
  const lines = `${base || ''}\n${other || ''}`
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  return [...new Set(lines)].join('\n')
}

const mergeUserApi = (base?: UserApiSyncData, other?: UserApiSyncData): UserApiSyncData => {
  const baseData = normalizeUserApiData(base)
  const otherData = normalizeUserApiData(other)
  const list = [...baseData.list]
  const ids = new Set(list.map(info => info.id))
  for (const info of otherData.list) {
    if (!ids.has(info.id)) list.push(info)
  }
  const scripts: Record<string, string> = {}
  for (const info of list) {
    // 同 id 冲突时以本机为准，本机脚本为空才用另一边的
    scripts[info.id] = baseData.scripts[info.id] || otherData.scripts[info.id] || ''
  }
  return { list, scripts }
}

// base 优先：先保留 base 的内容，再把 other 独有的追加进来
export const mergeData = (base: WebdavData, other: WebdavData): WebdavData => ({
  list: {
    defaultList: mergeMusicList(base.list.defaultList, other.list.defaultList),
    loveList: mergeMusicList(base.list.loveList, other.list.loveList),
    userList: mergeUserLists(base.list.userList, other.list.userList),
  },
  dislike: mergeDislike(base.dislike, other.dislike),
  userApi: mergeUserApi(base.userApi, other.userApi),
})

// 手动 / 启动时触发的同步
export const syncWebdav = async(): Promise<WebdavSyncResult> => {
  const cfg = getWebdavConfig()
  try {
    await ensureDirs(cfg)

    const local = await collectLocalData()
    const localMd5 = getMd5(local)
    const remote = await pullRemote(cfg)
    const state = await getWebdavSyncState()

    if (!remote) {
      await pushRemote(cfg, local)
      log.info('[webdav] upload initial data')
      return { action: 'upload', message: '已上传本机数据到 WebDAV' }
    }

    const remoteMd5 = remote.payload.md5 || getMd5(remote.payload.data)

    if (remoteMd5 == localMd5) {
      await setWebdavSyncState({ md5: remoteMd5, updatedAt: remote.payload.updatedAt || Date.now(), syncedAt: Date.now() })
      return { action: 'none', message: '本机与 WebDAV 数据已一致' }
    }

    // 首次同步（没有本地记录）时，本机还是空的就直接拉取远程
    if (!state && isLocalEmpty(local)) {
      await saveBackup(local, remote)
      await applyRemoteData(remote.payload.data)
      await setWebdavSyncState({ md5: remoteMd5, updatedAt: remote.payload.updatedAt || Date.now(), syncedAt: Date.now() })
      log.info('[webdav] download to empty local')
      return { action: 'download', message: '已从 WebDAV 下载数据' }
    }

    const localChanged = state ? localMd5 != state.md5 : true
    const remoteChanged = state ? remoteMd5 != state.md5 : true

    if (localChanged && !remoteChanged) {
      await pushRemote(cfg, local)
      log.info('[webdav] upload changed local data')
      return { action: 'upload', message: '已上传本机改动到 WebDAV' }
    }

    if (!localChanged && remoteChanged) {
      await saveBackup(local, remote)
      await applyRemoteData(remote.payload.data)
      await setWebdavSyncState({ md5: remoteMd5, updatedAt: remote.payload.updatedAt || Date.now(), syncedAt: Date.now() })
      log.info('[webdav] download changed remote data')
      return { action: 'download', message: '已拉取 WebDAV 上的新数据' }
    }

    // 两边都改过（或首次同步且两边都有数据）：直接并集合并，不再弹选择框。
    // 合并只增不删，同一条目冲突时以本机为准；歌单名与来源另按 locationUpdateTime 取较新的一方。
    const merged = mergeData(local, remote.payload.data)
    await saveBackup(local, remote)
    await applyRemoteData(merged)
    await pushRemote(cfg, merged)
    log.info('[webdav] merged automatically')
    return { action: 'merge', message: '已自动合并两边数据并同步到 WebDAV' }
  } catch (err: any) {
    log.error(`[webdav] sync error: ${err?.message}`)
    throw err
  }
}

// 导出：本机数据直接覆盖 WebDAV
export const exportToWebdav = async(): Promise<string> => {
  const cfg = getWebdavConfig()
  await ensureDirs(cfg)
  const local = await collectLocalData()
  const localMd5 = getMd5(local)
  const remote = await pullRemote(cfg)
  await saveBackup(local, remote)
  if (remote) {
    const remoteMd5 = remote.payload.md5 || getMd5(remote.payload.data)
    if (remoteMd5 == localMd5) {
      await setWebdavSyncState({ md5: remoteMd5, updatedAt: remote.payload.updatedAt || Date.now(), syncedAt: Date.now() })
      return '两边数据本来就一致，无需导出'
    }
  }
  await pushRemote(cfg, local)
  log.info('[webdav] export local -> remote')
  return '已导出到 WebDAV'
}

// 导入：用 WebDAV 数据直接覆盖本机
export const importFromWebdav = async(): Promise<string> => {
  const cfg = getWebdavConfig()
  const remote = await pullRemote(cfg)
  if (!remote) throw new Error('WebDAV 上还没有数据文件，无法导入')
  const local = await collectLocalData()
  await saveBackup(local, remote)
  await applyRemoteData(remote.payload.data)
  const remoteMd5 = remote.payload.md5 || getMd5(remote.payload.data)
  await setWebdavSyncState({ md5: remoteMd5, updatedAt: remote.payload.updatedAt || Date.now(), syncedAt: Date.now() })
  log.info('[webdav] import remote -> local')
  return '已从 WebDAV 导入'
}

// 测试连接：确认地址、账号、目录是否可用
export const testWebdav = async(): Promise<string> => {
  const cfg = getWebdavConfig()
  await ensureDirs(cfg)
  const res = await request(cfg, 'GET', cfg.fileUrl)
  if (res.status == 404) return '连接成功，远程还没有数据文件（首次同步时会创建）'
  if (!res.ok) throw createHttpError(res.status)
  return '连接成功，已找到远程数据文件'
}

export const restoreWebdavBackup = async(kind: 'local' | 'remote'): Promise<string> => {
  const backup = await getWebdavRemoteBackup()
  if (!backup) throw new Error('没有可恢复的备份')
  const text = kind == 'local' ? backup.localText : backup.text
  if (!text) throw new Error(kind == 'local' ? '没有本机备份' : '没有 WebDAV 备份')
  let payload: WebdavPayload
  try {
    payload = JSON.parse(text) as WebdavPayload
  } catch {
    throw new Error('备份内容已损坏，无法恢复')
  }
  if (!payload?.data?.list) throw new Error('备份内容已损坏，无法恢复')
  // 恢复前把当前数据再备份一次，方便反悔；但这一半的远端备份要原样留着，
  // 否则恢复一次之后另一个按钮就没有可恢复的内容了
  await saveBackup(await collectLocalData(), null, {
    text: backup.text,
    md5: backup.md5,
    updatedAt: backup.updatedAt,
  })
  await applyRemoteData(payload.data)
  // 恢复远程等于本机与远端重新对齐，同步状态跟着远端走，避免下次同步误判成双端都改过
  if (kind == 'remote') {
    await setWebdavSyncState({ md5: payload.md5, updatedAt: payload.updatedAt, syncedAt: Date.now() })
  }
  return kind == 'local' ? '已恢复同步前的本机数据' : '已恢复同步前的 WebDAV 数据'
}
