import { httpFetch } from '../../request'
import { formatPlayTime } from '../../index'

// 汽水音乐（qishui）接口说明（2026-12 实测可用，全部免登录）：
// 1. App 侧发现页主机 beta-luna.douyin.com，只需要一组设备参数 + Luna App 的 UA
//    - 榜单：POST /luna/discover              -> blocks[type=discover_top_song_list]
//    - 推荐歌单：POST /luna/discover/mix       -> inner_block[].resources[].entity.playlist
//    - 歌单详情：POST /luna/playlist/detail    -> media_resources[].entity.track_wrapper.track
// 2. 搜索走车机 Luna 开放平台 open.douyin.com，用 client_token 游客令牌
//    - GET  open.qishui.com/api/luna/v1/platform/client/token/get/  取令牌
//    - POST open.douyin.com/api/luna/v1/platform/search/            取搜索结果
// 3. PC 侧那条（api.qishui.com/luna/pc/...）需要 X-Helios / X-Medusa 签名或登录 Cookie，这里不用

const APP_UA = 'Luna/19.1.0 Android'
const SDK_UA = 'LunaOpenSDK/1.0.10'
const LUNA_HOST = 'https://beta-luna.douyin.com'
const OPEN_HOST = 'https://open.douyin.com/api/luna/v1/platform'
const TOKEN_HOST = 'https://open.qishui.com/api/luna/v1/platform'

const randomDigits = (length) => {
  let out = ''
  while (out.length < length) out += String(Math.floor(Math.random() * 10))
  return out
}

// 与汽水客户端同形的设备号，冷启动一次生成，进程内复用
const deviceId = randomDigits(19)
const installId = randomDigits(16)

/** App 侧（发现页 / 歌单详情）的公共查询参数 */
export const appQuery = () => `aid=386088&app_name=luna&region=cn&geo_region=cn&os_region=cn&device_id=${deviceId}&iid=${installId}&device_platform=android&version_code=30020100&version_name=3.0.2.1&channel=official`

/** 车机 Luna 开放平台的公共查询参数 */
const sdkQuery = (extras = '') => {
  const base = [
    'aid=765213',
    'app_id=765213',
    'app_name=byte_autoservice_lite',
    'version_code=100010',
    'version_name=1.0.10',
    'channel=bydSong',
    'sdk_aid=753999',
    'caller_name=luna_open_sdk',
    'sdk_version_code=100000100',
    'sdk_version_name=0.0.1',
    'sdk_channel=Test',
    'vehicle_type=BYD',
    'device_brand=BYD',
    'device_type=BYD',
    'device_platform=android',
    'resolution=1920x1080',
    'os_version=13',
    'ac=wifi',
    `device_id=${deviceId}`,
    `did=${deviceId}`,
    `iid=${deviceId}`,
    `vehicle_id=qishui-${deviceId}`,
    `_timestamp=${Math.floor(Date.now() / 1000)}`,
    `_nonce=${Math.floor(Math.random() * 65535)}`,
  ].join('&')
  return extras ? `${base}${extras}` : base
}

// 发现页一次约 1.6MB，车机弱网下给足 30 秒
const request = (url, options) => httpFetch(url, { timeout: 30000, ...options }).promise.then(({ statusCode, body }) => {
  if (statusCode < 200 || statusCode >= 300) throw new Error(`汽水接口请求失败（HTTP ${statusCode}）`)
  if (!body) throw new Error('汽水接口返回空数据')
  if (typeof body === 'string') {
    try {
      return JSON.parse(body)
    } catch {
      throw new Error('汽水接口返回数据解析失败')
    }
  }
  return body
})

/** App 侧 POST：发现页、推荐歌单、歌单详情都用它 */
export const lunaPost = (path, payload = {}) => {
  return request(`${LUNA_HOST}${path}?${appQuery()}`, {
    method: 'post',
    headers: {
      'User-Agent': APP_UA,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: payload,
  })
}

let clientToken = ''
let clientTokenExpiresAt = 0

const fetchClientToken = () => {
  return request(`${TOKEN_HOST}/client/token/get/?${sdkQuery('&trigger_type=cold_start')}`, {
    method: 'get',
    headers: { 'User-Agent': SDK_UA },
  }).then((data) => {
    const token = data && data.client_token
    if (typeof token !== 'string' || !token) throw new Error('汽水接口未返回访问令牌')
    clientToken = token
    clientTokenExpiresAt = Number(data.expires_time) * 1000 || 0
    return token
  })
}

/** 车机 Luna 开放平台 POST（游客令牌，不需要登录） */
export const platformPost = async(path, payload = {}) => {
  if (!clientToken || (clientTokenExpiresAt > 0 && Date.now() > clientTokenExpiresAt - 60000)) await fetchClientToken()
  const send = (token) => request(`${OPEN_HOST}${path}?${sdkQuery()}`, {
    method: 'post',
    headers: {
      'User-Agent': SDK_UA,
      'Content-Type': 'application/json',
      'access-token': token,
    },
    body: { ...payload, common_params: {} },
  })
  const readCode = (data) => Number((data && (data.err_no ?? (data.data && data.data.error_code))) || 0)

  let data = await send(clientToken)
  const code = readCode(data)
  if (!code) return (data && data.data) || {}
  // 28001007 / 28001008：令牌缺失或过期，换一次令牌重试
  if (code === 28001007 || code === 28001008) {
    await fetchClientToken()
    data = await send(clientToken)
    if (!readCode(data)) return (data && data.data) || {}
  }
  throw new Error((data && data.err_msg) || `汽水接口错误（${readCode(data) || code}）`)
}

/**
 * 发现页响应（约 1.6MB）：三张榜与发现页歌单块都在里面
 * 榜单页与歌单页共用一次请求，缓存 60 秒，避免为三张榜连拉三次
 */
const discoverCache = {
  at: 0,
  data: null,
  pending: null,
}

export const getDiscover = () => {
  if (discoverCache.data && Date.now() - discoverCache.at < 60000) return Promise.resolve(discoverCache.data)
  if (discoverCache.pending) return discoverCache.pending
  discoverCache.pending = lunaPost('/luna/discover', { first_request: true }).then((data) => {
    discoverCache.data = data
    discoverCache.at = Date.now()
    discoverCache.pending = null
    return data
  }).catch((err) => {
    discoverCache.pending = null
    throw err
  })
  return discoverCache.pending
}

/**
 * 汽水图床地址：urls[0] + uri + 尺寸后缀
 * 只拼前两段会返回 400（界面表现就是封面加载不出来）
 */
export const coverUrl = (cover, size = 500) => {
  if (!cover) return ''
  if (typeof cover === 'string') return cover
  const urls = Array.isArray(cover.urls) ? cover.urls : []
  const uri = typeof cover.uri === 'string' ? cover.uri : ''
  if (urls.length && uri) {
    const base = urls[0].endsWith('/') ? urls[0] : `${urls[0]}/`
    const prefix = typeof cover.template_prefix === 'string' ? cover.template_prefix.trim() : ''
    return `${base}${uri}${prefix ? `~${prefix}-resize:${size}:${size}.webp` : `~c5_${size}x${size}.jpg`}`
  }
  return urls[0] || ''
}

/** 单曲详情：车机 Luna 开放平台的 /media/mget/，返回的 track_entity.display_info 里带逐字歌词 */
export const fetchTrackDetail = async(trackId) => {
  const id = String(trackId || '').trim()
  if (!/^\d+$/.test(id)) throw new Error('无效的汽水曲目 ID')
  const data = await platformPost('/media/mget/', {
    media_list: [{ id, type: 'track' }],
    card_context: {},
  })
  const list = Array.isArray(data && data.media_list) ? data.media_list : []
  const item = list.find(media => String((media && media.media_id) || (media && media.track_entity && media.track_entity.base_info && media.track_entity.base_info.id)) === id) || list[0]
  return (item && item.track_entity) || null
}

const isAudioUrl = (url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 2048) return false
  if (/\.(jpe?g|png|webp|gif|bm?p|svg|lrc|json|mp4|m3u8)(\?|$)/i.test(url)) return false
  if (/douyinpic|avatar|\/img\//i.test(url)) return false
  return true
}

/**
 * 在曲目实体里找播放地址：接口字段名随版本变动过（play_url / audio_info.url_list / video_model ...），
 * 这里按字段名打分递归查找，宁可找不到也不返回封面之类的图片链接
 */
const findPlayUrl = (entity) => {
  const hits = []
  const walk = (node, path, depth) => {
    if (!node || depth > 6) return
    if (typeof node === 'string') {
      if (isAudioUrl(node)) hits.push({ url: node, path })
      return
    }
    if (typeof node !== 'object') return
    for (const key of Object.keys(node)) {
      const value = node[key]
      const nextPath = `${path}.${key}`
      if (typeof value === 'string') {
        if (!isAudioUrl(value)) continue
        let score = 0
        if (/play/i.test(key)) score += 6
        if (/audio|stream|music/i.test(key)) score += 5
        if (/url|uri|src/i.test(key)) score += 2
        if (/backup|backup_url/i.test(key)) score -= 1
        hits.push({ url: value, path: nextPath, score })
      } else {
        walk(value, nextPath, depth + 1)
      }
    }
  }
  walk(entity, '', 0)
  if (!hits.length) return ''
  hits.sort((a, b) => (b.score || 0) - (a.score || 0))
  return hits[0].url
}

/** 内置取链：直接用车机 Luna 平台的单曲详情找音频地址，取不到就抛错交给上层兜底 */
export const fetchTrackAudioUrl = async(trackId) => {
  const track = await fetchTrackDetail(trackId)
  if (!track) throw new Error('汽水未返回曲目信息')
  const url = findPlayUrl(track)
  if (!url) throw new Error('汽水未返回可播放地址')
  return url
}

const formatLrcTime = (ms) => {
  const total = Math.max(0, Math.round(Number(ms) || 0))
  const m = Math.floor(total / 60000)
  const s = Math.floor((total % 60000) / 1000)
  const rest = total % 1000
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(rest).padStart(3, '0')}`
}

/**
 * 汽水的歌词是逐字格式：每行 `[起始ms,时长ms]<字偏移,字时长,0>字...`
 * 洛雪的 lxlyric 正好是同一套，只是行头要换成 [mm:ss.mmm]、字标记去掉第三段：
 * - lxlyric: `[00:01.630]<0,150>劳<150,120>资...`（逐字，用于歌词页卡拉OK效果）
 * - lyric:   去掉所有 <...> 的整行文本（标准 LRC，给不认逐字的地方用）
 */
export const parseQishuiLyric = (content) => {
  const rows = []
  for (const line of String(content || '').replace(/\r/g, '').split('\n')) {
    const matched = /^\[(\d+),(\d+)\]([\s\S]*)$/.exec(line.trim())
    if (!matched) continue
    const text = matched[3]
    if (!text.trim()) continue
    rows.push(`[${formatLrcTime(matched[1])}]${text}`)
  }
  if (!rows.length) return null
  const lxlyric = rows.join('\n').replace(/<(\d+,\d+),\d+>/g, '<$1>')
  return {
    lyric: lxlyric.replace(/<\d+,\d+>/g, ''),
    tlyric: '',
    rlyric: '',
    lxlyric,
  }
}

/** 从 track_entity 里取歌词文本（歌词直接嵌在 display_info.lyric_info.lyric_entity.content 里） */
export const pickLyricContent = (trackEntity) => {
  const display = (trackEntity && trackEntity.display_info) || {}
  const lyricInfo = display.lyric_info || {}
  const entity = lyricInfo.lyric_entity || display.lyric_entity || {}
  const content = entity.content || display.lyric || ''
  return typeof content === 'string' ? content : ''
}

/** 榜单里的曲目在 entity.ranked_track.track，歌单详情在 entity.track_wrapper.track，搜索结果在 entity.track */
export const pickTrack = (raw) => {
  if (!raw) return null
  const entity = raw.entity || {}
  return (entity.track_wrapper && entity.track_wrapper.track) ||
    (entity.ranked_track && entity.ranked_track.track) ||
    entity.track ||
    raw.track ||
    null
}

export const formatSinger = (artists) => {
  if (!Array.isArray(artists)) return ''
  return artists
    .map(artist => (artist && artist.name ? String(artist.name).trim() : ''))
    .filter(Boolean)
    .join('、')
}

/**
 * 汽水的曲目 -> 洛雪的旧版 musicInfo（汽水没有直链，types 留空，播放时交给换源兜底）
 * App 侧（发现页 / 歌单详情）的曲目是扁平结构：track.id / track.artists / track.album / track.duration
 * 车机侧（搜索）的曲目是嵌套结构：track.base_info / track.related_info / track.display_info
 * 两套都要认，字段缺一个就用另一套的
 */
export const normalizeTrack = (raw) => {
  const track = pickTrack(raw)
  if (!track) return null
  const base = track.base_info || track
  const related = track.related_info || {}
  const display = track.display_info || {}
  const id = String(base.id || track.id || '').trim()
  const name = String(base.name || track.name || '').trim()
  if (!id || !name) return null
  const artists = Array.isArray(related.artist_links)
    ? related.artist_links
    : (Array.isArray(track.artists) ? track.artists : [])
  const album = related.album_link || track.album || {}
  const cover = display.cover_url || album.url_cover || track.url_cover
  // App 侧 duration 与车机侧 duration_ms 都是毫秒
  const duration = Number(base.duration_ms || track.duration_ms || track.duration) || 0
  return {
    singer: formatSinger(artists) || '未知歌手',
    name,
    albumName: album.name ? String(album.name) : '',
    albumId: album.id ? String(album.id) : '',
    songmid: id,
    source: 'qishui',
    interval: formatPlayTime(Math.round(duration / 1000)),
    img: coverUrl(cover),
    lrc: null,
    otherSource: null,
    types: [],
    _types: {},
    typeUrl: {},
  }
}

/** 汽水的歌单 -> 洛雪的歌单卡（App 侧 id 在顶层，车机侧 id 在 base_info 里） */
export const normalizePlaylist = (playlist) => {
  if (!playlist) return null
  const base = playlist.base_info || playlist
  const display = playlist.display_info || playlist
  const id = String(base.id || '')
  if (!id) return null
  const owner = playlist.owner_info || playlist.owner || (playlist.relation_info && playlist.relation_info.owner) || {}
  return {
    id,
    name: String(base.title || base.name || '').trim() || '汽水歌单',
    author: String(owner.nickname || owner.name || '').trim() || '汽水音乐',
    img: coverUrl(display.url_cover || base.url_cover),
    desc: String(base.desc || '').trim(),
    total: Number(base.count_tracks || playlist.count_tracks) || 0,
    play_count: '',
    time: '',
    source: 'qishui',
  }
}

/** 发现页歌单块里的 playlist 结构 */
export const normalizeBlockPlaylist = (playlist) => {
  if (!playlist || !playlist.id) return null
  const owner = playlist.owner || playlist.owner_info || {}
  return {
    id: String(playlist.id),
    name: String(playlist.title || playlist.name || '').trim() || '汽水歌单',
    author: String(owner.nickname || owner.name || '').trim() || '汽水音乐',
    img: coverUrl(playlist.url_cover || playlist.cover_url),
    desc: String(playlist.desc || '').trim(),
    total: Number(playlist.count_tracks) || 0,
    play_count: '',
    time: '',
    source: 'qishui',
  }
}
