import apiSourceInfo from './api-source-info'

// import temp_api_kw from './kw/api-temp'
// import test_api_kg from './kg/api-test'
// import test_api_kw from './kw/api-test'
// import test_api_tx from './tx/api-test'
// import test_api_wy from './wy/api-test'
// import test_api_mg from './mg/api-test'

// import direct_api_kg from './kg/api-direct'
// import direct_api_kw from './kw/api-direct'
// import direct_api_tx from './tx/api-direct'
// import direct_api_wy from './wy/api-direct'
// import direct_api_mg from './mg/api-direct'

import settingState from '@/store/setting/state'


const apiList = {
  // temp_api_kw,
  // // test_api_bd: require('./bd/api-test'),
  // test_api_kg,
  // test_api_kw,
  // test_api_tx,
  // test_api_wy,
  // test_api_mg,
  // direct_api_kg,
  // direct_api_kw,
  // direct_api_tx,
  // direct_api_wy,
  // direct_api_mg,
  // test_api_tx: require('./tx/api-test'),
  // test_api_wy: require('./wy/api-test'),
  // test_api_xm: require('./xm/api-test'),
}
const supportQuality = {}

for (const api of apiSourceInfo) {
  supportQuality[api.id] = api.supportQualitys
  // for (const source of Object.keys(api.supportQualitys)) {
  //   const path = `./${source}/api-${api.id}`
  //   console.log(path)
  //   apiList[`${api.id}_api_${source}`] = path
  // }
}

const getAPI = source => apiList[`${settingState.setting['common.apiSource']}_api_${source}`]

// 第三方音源脚本里汽水音乐的 id 一般写作 qs，而本应用内部用 qishui，这里做双向别名
const sourceAlias = {
  qishui: 'qs',
  qs: 'qishui',
}

const wrapUserApi = (api, alias) => {
  const withAlias = songInfo => {
    if (!songInfo || typeof songInfo !== 'object') return songInfo
    const info = { ...songInfo, source: alias }
    if (typeof info.id === 'string' && info.id.startsWith('qishui_')) info.id = `qs_${info.id.slice(7)}`
    return info
  }
  const wrapped = {}
  if (api.getMusicUrl) wrapped.getMusicUrl = (songInfo, type) => api.getMusicUrl(withAlias(songInfo), type)
  if (api.getLyric) wrapped.getLyric = songInfo => api.getLyric(withAlias(songInfo))
  if (api.getPic) wrapped.getPic = songInfo => api.getPic(withAlias(songInfo))
  return wrapped
}

// 在某个脚本源表里按 id / 别名找接口
const findInScriptApis = (bag, source) => {
  if (!bag) return null
  if (bag[source]) return bag[source]
  const alias = sourceAlias[source]
  const aliasedApi = alias ? bag[alias] : null
  return aliasedApi ? wrapUserApi(aliasedApi, alias) : null
}

const apis = source => {
  if (/^user_api/.test(settingState.setting['common.apiSource'])) {
    const api = findInScriptApis(global.lx.apis, source) || findInScriptApis(global.lx.scriptApis, source)
    if (api) return api
    throw new Error('Api is not found')
  }
  const api = getAPI(source)
  if (api) return api
  // 内置源里没有这个平台（汽水就是这种）：只要用户启用过带它的音源脚本就能取链
  const scriptApi = findInScriptApis(global.lx.scriptApis, source)
  if (scriptApi) return scriptApi
  throw new Error('Api is not found')
}

export { apis, supportQuality }
