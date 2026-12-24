import { platformPost, normalizeTrack } from './util'

const pageSize = 30

const searchId = () => {
  let out = ''
  while (out.length < 32) out += Math.floor(Math.random() * 16).toString(16)
  return out
}

export default {
  limit: pageSize,

  // 汽水搜索走车机 Luna 开放平台的 /search/（游客令牌，免登录）
  // 接口用绝对 cursor 翻页，所以按 limit 换算 cursor，allPage 交给响应里的 has_more
  async search(text, page = 1, limit = pageSize) {
    const keyword = String(text || '').trim()
    if (!keyword) throw new Error('搜索关键词不能为空')
    const size = Math.min(Math.max(Number(limit) || pageSize, 1), 50)
    const cursor = (page - 1) * size
    const id = searchId()

    const data = await platformPost('/search/', {
      q: keyword,
      cursor: String(cursor),
      search_id: id,
      from_search_id: id,
      search_method: 'input',
      search_type: 'track',
      search_scene: 'normal',
      scene_name: 'search',
      ab_param: '',
      last_viewed_media: {},
    })

    const groups = Array.isArray(data && data.result_groups) ? data.result_groups : []
    const group = groups.find(item => item && item.id === 'tracks') || groups[0] || {}
    const rows = Array.isArray(group.data) ? group.data : []
    const list = rows.map(normalizeTrack).filter(Boolean)

    return {
      list: list.slice(0, size),
      limit: size,
      total: 0,
      allPage: group.has_more === true ? page + 1 : page,
      source: 'qishui',
    }
  },
}
