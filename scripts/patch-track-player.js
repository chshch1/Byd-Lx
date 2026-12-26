#!/usr/bin/env node
/**
 * BYD DiLink 车机适配补丁
 *
 * react-native-track-player（lyswhut fork）创建的 MediaSession 只打开了
 * FLAG_HANDLES_QUEUE_COMMANDS，没有打开 FLAG_HANDLES_MEDIA_BUTTONS /
 * FLAG_HANDLES_TRANSPORT_CONTROLS，也没有设置 setSessionActivity，
 * 并且在暂停时会把 session 置为非 active。
 *
 * 结果：车机（BYD DiLink）方向盘媒体键、蓝牙耳机按键、车机媒体卡片
 * 都拿不到这个 app，方向盘切歌/暂停无效。
 *
 * 这里在依赖安装后对 node_modules 里的源码做增量式替换，幂等：已打过补丁会跳过。
 */
const fs = require('fs')
const path = require('path')

const FILE = path.join(
  __dirname,
  '..',
  'node_modules',
  'react-native-track-player',
  'android',
  'src',
  'main',
  'java',
  'com',
  'guichaguri',
  'trackplayer',
  'service',
  'metadata',
  'MetadataManager.java',
)

if (!fs.existsSync(FILE)) {
  console.error('[patch-track-player] 未找到 react-native-track-player，车机能力补丁无法应用，构建终止')
  process.exit(1)
}

let src = fs.readFileSync(FILE, 'utf8')
const original = src
let count = 0

const missed = []
const replace = (from, to, tag) => {
  if (!src.includes(from)) {
    if (src.includes(to)) {
      console.log(`[patch-track-player] ${tag}: 已是补丁后状态`)
      return
    }
    // 匹配不到就记下来，最后统一让构建失败：静默产出「能装但车机键失效」的包比构建失败更糟
    console.error(`[patch-track-player] ${tag}: 未匹配到目标代码，上游可能已变更`)
    missed.push(tag)
    return
  }
  src = src.replace(from, to)
  count++
  console.log(`[patch-track-player] ${tag}: 已应用`)
}

// 1. 会话能力：允许处理媒体按键与传输控制
replace(
  'session.setFlags(MediaSessionCompat.FLAG_HANDLES_QUEUE_COMMANDS);',
  'session.setFlags(MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS\n'
  + '                | MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS\n'
  + '                | MediaSessionCompat.FLAG_HANDLES_QUEUE_COMMANDS);',
  'session flags',
)

// 2. 媒体卡片点击回到 app + 系统媒体键 PendingIntent
replace(
  '        builder.setContentIntent(PendingIntent.getActivity(context, 0, openApp, PendingIntent.FLAG_CANCEL_CURRENT));',
  '        PendingIntent contentIntent = PendingIntent.getActivity(context, 0, openApp, PendingIntent.FLAG_CANCEL_CURRENT);\n'
  + '        builder.setContentIntent(contentIntent);\n'
  + '\n'
  + '        // BYD/车机适配：车机媒体卡片、方向盘的"媒体"键点击可回到 app\n'
  + '        session.setSessionActivity(contentIntent);\n'
  + '        // BYD/车机适配：进程被系统回收后，系统仍能把媒体键广播投递到本 app\n'
  + '        session.setMediaButtonReceiver(MediaButtonReceiver.buildMediaButtonPendingIntent(\n'
  + '                context, PlaybackStateCompat.ACTION_PLAY_PAUSE));',
  'session activity & media button receiver',
)

// 3. 会话保持 active：暂停/停止时也不释放，方向盘第一次按"播放"就能唤起
replace(
  '    public void setActive(boolean active) {\n'
  + '        if (session.isActive() == active) return;\n'
  + '        this.session.setActive(active);',
  '    public void setActive(boolean active) {\n'
  + '        // BYD/车机适配：服务存活期间始终让 session 保持 active，\n'
  + '        // 否则暂停后方向盘媒体键会被系统丢给别的播放器\n'
  + '        if (!session.isActive()) this.session.setActive(true);',
  'session keep active',
)

if (missed.length) {
  console.error(`[patch-track-player] 有 ${missed.length} 处补丁未应用（${missed.join(', ')}），构建终止`)
  process.exit(1)
}

if (src !== original) {
  fs.writeFileSync(FILE, src)
  console.log(`[patch-track-player] 完成，共应用 ${count} 处修改`)
} else {
  console.log('[patch-track-player] 无需修改')
}
