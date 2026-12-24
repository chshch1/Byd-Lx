import { lunaPost, platformPost, normalizeTrack, normalizePlaylist, normalizeBlockPlaylist } from './util'

const limitList = 30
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

  // 获取推荐歌单（发现页混排），接口只给第一页
  async getList(sortId, tagId, page = 1) {
    if (page > 1) return { list: [], total: 0, page, limit: limitList, source: 'qishui' }
    const data = await lunaPost('/luna/discover/mix', { count: limitList })
    const blocks = Array.isArray(data && data.inner_block) ? data.inner_block : []
    const list = []
    const seen = new Set()
    for (const block of blocks) {
      const resources = Array.isArray(block && block.resources) ? block.resources : []
      for (const item of resources) {
        const entity = (item && item.entity) || {}
        const playlist = normalizeBlockPlaylist(entity.playlist || (entity.playlist_wrapper && entity.playlist_wrapper.playlist))
        if (!playlist || seen.has(playlist.id)) continue
        seen.add(playlist.id)
        list.push(playlist)
      }
    }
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
