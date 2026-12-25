import leaderboard from './leaderboard'
import songList from './songList'
import musicSearch from './musicSearch'
import { apis } from '../api-source'
import { fetchTrackAudioUrl, fetchTrackDetail, pickLyricContent, parseQishuiLyric } from './util'

// 汽水音乐（qishui）：接歌单广场、推荐歌单、热歌/新歌/欧美三张榜、歌曲与歌单搜索
// 汽水没有洛雪的原生平台位，也没有内置播放接口：
// - 取播放链接统一交给自定义音源（脚本里声明了 qishui 的 musicUrl 才会真去汽水取链）
// - 没声明时直接失败，上层按「歌名 + 歌手」自动换到其它平台，与不支持的平台走同一条兜底
// - 歌词走单曲详情的内嵌 lyric_info（逐字格式，与洛雪 lxlyric 同构）
// - 因此这里不提供 hotSearch / comment，也不参与换源候选（见 musicSdk/index.js 的 excludeSource）
//
// 注意：core 对这两个方法的调用都是 `musicSdk[源].getMusicUrl(...).promise`、
// `musicSdk[源].getLyric(...).promise`，返回值必须是 request 对象（带 promise / cancelHttp）。
// 早前直接返回 async 函数产出的裸 Promise，core 取 `.promise` 得到 undefined 会立刻判失败，
// 表现就是「歌词获取失败 → 尝试换源 → 播放正常但一直没有歌词」，所以这里统一包一层。
const createRequest = (promise) => ({ promise, cancelHttp: () => {} })

const NO_URL_ERROR = '汽水无法取链'

// 各调用点传进来的 songInfo 字段并不统一：内部 toOldMusicInfo 给 songmid，
// 脚本/旧数据里可能是 songId，少数场景只剩music id（qishui_<trackId>）
const pickTrackId = (songInfo) => {
  if (!songInfo) return ''
  const raw = songInfo.songmid || songInfo.songId || songInfo.trackId || songInfo.id || ''
  return String(raw).replace(/^qishui_/, '').trim()
}

// 自定义音源脚本返回的可能是 request 对象，也可能已经是 Promise
const resolveLyricResult = (result) => {
  if (!result) return Promise.resolve(null)
  return typeof result.then === 'function' ? result : result.promise
}

const qishui = {
  leaderboard,
  songList,
  musicSearch,
  // 取链顺序：先自定义音源脚本（有脚本时才真去汽水取链），脚本不可用或失败再用内置的曲目详情兜底
  getMusicUrl(songInfo, type) {
    const id = pickTrackId(songInfo)
    let scriptRequest = null
    let scriptError = null
    try {
      scriptRequest = apis('qishui').getMusicUrl(songInfo, type)
    } catch (err) {
      scriptError = err
    }

    const viaBuiltin = () => {
      if (!id) return Promise.reject(new Error(NO_URL_ERROR))
      return fetchTrackAudioUrl(id).then(url => ({ type, url }))
    }

    const fail = () => {
      // 没拿到脚本接口（Api is not found）与脚本取链自己失败要分开说，否则用户会被引去反复检查脚本有没有启用
      if (scriptError && /Api is not found/i.test(String(scriptError.message))) {
        return new Error(`${NO_URL_ERROR}：未启用脚本`)
      }
      return new Error(`${NO_URL_ERROR}：脚本未取到`)
    }

    if (scriptRequest && scriptRequest.promise && typeof scriptRequest.promise.then === 'function') {
      return {
        promise: scriptRequest.promise.catch(() => viaBuiltin().catch(() => {
          throw fail()
        })),
        cancelHttp: () => {
          try {
            if (scriptRequest.cancelHttp) scriptRequest.cancelHttp()
          } catch {}
        },
      }
    }

    return createRequest(viaBuiltin().catch(() => {
      throw fail()
    }))
  },
  getMusicUrls(musicInfo, cb) {
    const tasks = []
    for (const type of musicInfo.types) tasks.push(qishui.getMusicUrl(musicInfo, type.type).promise)
    Promise.all(tasks).then(urlInfo => {
      const typeUrl = {}
      for (const info of urlInfo) typeUrl[info.type] = info.url
      cb(typeUrl)
    }).catch(() => { cb({}) })
  },
  getPic(songInfo) {
    return Promise.resolve(songInfo && songInfo.img ? songInfo.img : null)
  },
  // 歌词：优先自定义音源脚本，其次是车机 Luna 平台的单曲详情（歌词直接内嵌在响应里，免登录）
  getLyric(songInfo) {
    return createRequest((async() => {
      try {
        const lyricInfo = await resolveLyricResult(apis('qishui').getLyric(songInfo))
        if (lyricInfo && lyricInfo.lyric) return lyricInfo
      } catch {}

      const id = pickTrackId(songInfo)
      if (!id) throw new Error('汽水歌曲信息里没有曲目 ID，无法获取歌词')
      const track = await fetchTrackDetail(id)
      const parsed = parseQishuiLyric(pickLyricContent(track))
      if (!parsed) throw new Error('汽水暂无该歌曲的歌词')
      return parsed
    })())
  },
  getMusicDetailPageUrl(songInfo) {
    return `https://music.douyin.com/qishui/share/track?track_id=${pickTrackId(songInfo)}`
  },
}

export default qishui
