import leaderboard from './leaderboard'
import songList from './songList'
import musicSearch from './musicSearch'
import { apis } from '../api-source'
import { fetchTrackDetail, pickLyricContent, parseQishuiLyric } from './util'

// 汽水音乐（qishui）：接歌单广场、推荐歌单、热歌/新歌/欧美三张榜、歌曲与歌单搜索
// 汽水没有洛雪的原生平台位，也没有内置播放接口：
// - 取播放链接统一交给自定义音源（脚本里声明了 qishui 的 musicUrl 才会真去汽水取链）
// - 没声明时抛错，上层按「歌名 + 歌手」自动换到其它平台，与不支持的平台走同一条兜底
// - 歌词走单曲详情的内嵌 lyric_info（逐字格式，与洛雪 lxlyric 同构）
// - 因此这里不提供 hotSearch / comment，也不参与换源候选（见 musicSdk/index.js 的 excludeSource）
const qishui = {
  leaderboard,
  songList,
  musicSearch,
  getMusicUrl(songInfo, type) {
    try {
      return apis('qishui').getMusicUrl(songInfo, type)
    } catch {
      throw new Error('汽水音乐没有内置播放接口，已按歌名 + 歌手换源')
    }
  },
  getMusicUrls(musicInfo, cb) {
    const tasks = []
    for (const type of musicInfo.types) tasks.push(qishui.getMusicUrl(musicInfo, type.type).promise)
    Promise.all(tasks).then(urlInfo => {
      const typeUrl = {}
      for (const info of urlInfo) typeUrl[info.type] = info.url
      cb(typeUrl)
    })
  },
  getPic(songInfo) {
    return Promise.resolve(songInfo && songInfo.img ? songInfo.img : null)
  },
  // 歌词：优先自定义音源脚本，其次是车机 Luna 平台的单曲详情（歌词直接内嵌在响应里，免登录）
  async getLyric(songInfo) {
    try {
      return await apis('qishui').getLyric(songInfo)
    } catch {}
    const track = await fetchTrackDetail(songInfo && songInfo.songmid)
    const parsed = parseQishuiLyric(pickLyricContent(track))
    if (!parsed) throw new Error('汽水暂无该歌曲的歌词')
    return parsed
  },
  getMusicDetailPageUrl(songInfo) {
    return `https://music.douyin.com/qishui/share/track?track_id=${songInfo && songInfo.songmid ? songInfo.songmid : ''}`
  },
}

export default qishui
