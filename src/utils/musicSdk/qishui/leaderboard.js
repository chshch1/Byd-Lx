import { getDiscover, normalizeTrack } from './util'

// 汽水的三张榜整块塞在发现页响应里（discover_top_song_list），各 50 首，每周更新
// bangid 用我们自己的短标识，取歌时按标题对到具体那块，不写死服务端下发的 inner_block_id
const boardList = [
  { id: 'qishui__hot', name: '热歌榜', bangid: 'hot' },
  { id: 'qishui__new', name: '新歌榜', bangid: 'new' },
  { id: 'qishui__west', name: '欧美榜', bangid: 'west' },
]

const boardKeyword = {
  hot: '热歌',
  new: '新歌',
  west: '欧美',
}

const pageLimit = 50

const getChartBlocks = (data) => {
  const blocks = Array.isArray(data && data.blocks) ? data.blocks : []
  const list = []
  for (const block of blocks) {
    if (!block || block.type !== 'discover_top_song_list') continue
    const charts = Array.isArray(block.inner_block) ? block.inner_block : []
    list.push(...charts)
  }
  return list
}

export default {
  limit: pageLimit,

  async getBoards() {
    return {
      list: boardList,
      source: 'qishui',
    }
  },

  async getList(bangid, page = 1) {
    const keyword = boardKeyword[bangid]
    if (!keyword) throw new Error(`未知的汽水榜单：${bangid}`)
    // 三张榜都是一次给全 50 首，没有下一页
    if (page > 1) return { total: 0, list: [], limit: pageLimit, page, source: 'qishui' }

    const data = await getDiscover()
    const chart = getChartBlocks(data).find(block => String((block && block.title) || '').includes(keyword))
    if (!chart) throw new Error('汽水榜单数据缺失')

    const resources = Array.isArray(chart.resources)
      ? chart.resources
      : (Array.isArray(chart.inner_block) ? chart.inner_block : [])
    const list = resources.map(normalizeTrack).filter(Boolean)
    if (!list.length) throw new Error('汽水榜单暂无歌曲')

    return {
      total: list.length,
      list,
      limit: pageLimit,
      page,
      source: 'qishui',
    }
  },
}
