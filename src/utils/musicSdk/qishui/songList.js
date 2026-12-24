import { lunaPost, getDiscover, platformPost, normalizeTrack, normalizePlaylist, normalizeBlockPlaylist } from './util'

const limitList = 20
const limitSong = 30

const sortList = [
  {
    name: '推荐',
    tid: 'recommend',
    id: 'recommend',
  },
]

const tags = [
  {
    name: '推荐歌单',
    list: [
      {
        parent_id: 'recommend',
        parent_name: '推荐歌单',
        id: 'recommend',
        name: '推荐',
        source: 'qishui',
      },
    ],
  },
]

const searchId = () => {
  let out = ''
  while (out.length < 32) out += Math.floor(Math.random() * 16).toString(16)
  return out
}

// 歌单详情是游标分页：cursor / session_id 都由上一页响应带出来
const detailCursorState = new Map()

// 发现页混排块里的歌单
const pickMixPlaylists = (data, push) => {
  const blocks = Array.isArray(data && data.inner_block) ? data.inner_block : []
  for (const block of blocks) {
    const resources = Array.isArray(block && block.resources) ? block.resources : []
    for (const item of resources) {
      const entity = (item && item.entity) || {}
      push(normalizeBlockPlaylist(entity.playlist || (entity.playlist_wrapper && entity.playlist_wrapper.playlist)))
    }
  }
}

// 发现页的「猜你喜欢歌单」块（discover_feed_playlist）
const pickFeedPlaylists = (data, push) => {
  const blocks = Array.isArray(data && data.blocks) ? data.blocks : []
  for (const block of blocks) {
    if (!block || block.type !== 'discover_feed_playlist') continue
    const items = Array.isArray(block.inner_block) ? block.inner_block : []
    for (const item of items) {
      const resources = Array.isArray(item && item.resources) ? item.resources : []
      for (const res of resources) {
        push(normalizeBlockPlaylist((res && res.entity && res.entity.playlist) || null))
      }
    }
  }
}

export default {
  limit_list: limitList,
  limit_song: limitSong,
  sortList,
  successCode: 0,

  // 获取标签（汽水只有一栏推荐）
  async getTags() {
    return {
      hotTag: [],
      tags,
      source: 'qishui',
    }
  },

  /**
   * 获取推荐歌单
   * 混排接口 /luna/discover/mix 一次只回 8~12 张，发现页的 discover_feed_playlist 还有 10 张，
   * 两边都是真实推荐数据，合并去重后凑成一页（接口没有可用的 next_cursor，只出第一页）
   */
  async getList(sortId, tagId, page = 1) {
    if (page > 1) return { list: [], total: 0, page, limit: limitList, source: 'qishui' }
    const [mix, discover] = await Promise.all([
      lunaPost('/luna/discover/mix', { count: 30 }).catch(() => null),
      getDiscover().catch(() => null),
    ])
    const list = []
    const seen = new Set()
    const push = (playlist) => {
      if (!playlist || seen.has(playlist.id)) return
      seen.add(playlist.id)
      list.push(playlist)
    }
    pickMixPlaylists(mix, push)
    pickFeedPlaylists(discover, push)
    if (!list.length) throw new Error('汽水推荐歌单为空')
    return {
      list,
      total: list.length,
      page,
      limit: limitList,
      source: 'qishui',
    }
  },

  // 获取歌单详情
  async getListDetail(id, page = 1) {
    const cleanId = String(id || '').trim()
    if (!/^\d+$/.test(cleanId)) throw new Error('无效的汽水歌单 ID')
    const state = detailCursorState.get(cleanId) || { cursor: '', session_id: '' }
    const payload = { playlist_id: cleanId, count: limitSong }
    if (state.cursor) payload.cursor = state.cursor
    if (state.session_id) payload.session_id = state.session_id

    const data = await lunaPost('/luna/playlist/detail', payload)
    const resources = Array.isArray(data && data.media_resources)
      ? data.media_resources
      : (Array.isArray(data && data.media_entities) ? data.media_entities : [])
    const list = resources.map(normalizeTrack).filter(Boolean)

    const nextCursor = data && data.next_cursor ? String(data.next_cursor) : ''
    if (nextCursor) {
      detailCursorState.set(cleanId, {
        cursor: nextCursor,
        session_id: data && data.session_id ? String(data.session_id) : state.session_id,
      })
    } else {
      detailCursorState.delete(cleanId)
    }

    const playlist = (data && data.playlist) || {}
    const info = normalizePlaylist({ ...playlist, id: playlist.id || cleanId }) || {
      id: cleanId,
      name: '汽水歌单',
      author: '汽水音乐',
      img: '',
      desc: '',
      total: 0,
      source: 'qishui',
    }

    return {
      list,
      total: Number(info.total) || list.length,
      page,
      limit: limitSong,
      source: 'qishui',
      info,
    }
  },

  // 歌单搜索（车机 Luna 开放平台，游客令牌即可）
  async search(text, page = 1, limit = 20) {
    const keyword = String(text || '').trim()
    if (!keyword) throw new Error('搜索关键词不能为空')
    const cursor = (page - 1) * limit
    const id = searchId()
    const data = await platformPost('/search/', {
      q: keyword,
      cursor: String(cursor),
      search_id: id,
      from_search_id: id,
      search_method: 'input',
      search_type: 'playlist',
      search_scene: 'normal',
      scene_name: 'search',
      ab_param: '',
      last_viewed_media: {},
    })

    const groups = Array.isArray(data && data.result_groups) ? data.result_groups : []
    const group = groups.find(item => item && item.id === 'playlists') || groups[0] || {}
    const rows = Array.isArray(group.data) ? group.data : []
    const list = []
    for (const row of rows) {
      const entity = (row && row.entity) || {}
      const playlist = normalizePlaylist(entity.playlist)
      if (playlist) list.push(playlist)
    }

    return {
      list: list.slice(0, limit),
      limit,
      total: 0,
      allPage: group.has_more === true ? page + 1 : page,
      source: 'qishui',
    }
  },

  getDetailPageUrl(id) {
    return `https://music.douyin.com/qishui/share/playlist?playlist_id=${id}`
  },
}
