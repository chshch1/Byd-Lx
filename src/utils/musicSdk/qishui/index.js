import leaderboard from './leaderboard'
import songList from './songList'
import musicSearch from './musicSearch'
import { apis } from '../api-source'

// 汽水音乐（qishui）：接歌单广场、推荐歌单、热歌/新歌/欧美三张榜、歌曲与歌单搜索
// 汽水没有洛雪的原生平台位，也没有内置播放接口：
// - 取播放链接统一交给自定义音源（脚本里声明了 qishui 的 musicUrl 才会真去汽水取链）
// - 没声明时抛错，上层按「歌名 + 歌手」自动换到其它平台，与不支持的平台走同一条兜底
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
  getLyric(songInfo) {
    try {
      return apis('qishui').getLyric(songInfo)
    } catch {
      return Promise.reject(new Error('汽水音乐暂不支持获取歌词'))
    }
  },
  getMusicDetailPageUrl(songInfo) {
    return `https://music.douyin.com/qishui/share/track?track_id=${songInfo && songInfo.songmid ? songInfo.songmid : ''}`
  },
}

export default qishui
