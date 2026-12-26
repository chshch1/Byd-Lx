# 比亚迪 DiLink（车机）适配说明

本项目 **BydLX（中文名：洛雪音乐）** 基于官方 `lx-music-mobile` v1.9.4 二次开发，
自身版本号从 0.1.0 重新起算（tag: `v0.1.0`），在官方版本之上增加了车机适配层。比亚迪侧的语音协议部分移植自社区项目
[heyuzaixian1-cell/lx-music-Byd](https://github.com/heyuzaixian1-cell/lx-music-Byd)（其 BYD 部分又源自
[XuMaoyin/ddmusic](https://github.com/XuMaoyin/ddmusic)），媒体会话/媒体键部分是本项目新增。

目标是：

1. **成为车机认可的媒体应用**：能被车机媒体源/媒体面板发现，媒体卡片、方向盘、蓝牙按键都能控制它；
2. **方向盘切歌/暂停可用**：包括 app 在后台、暂停状态、以及进程被回收后再按一次也能接上；
3. **默认音乐 + 小迪语音**：补齐系统枚举音乐应用所需的声明，并支持用"伪装成白名单包名"的方式构建，
   让车机语音助手能把 LX Music 当成默认音乐；
4. **小迪语音点歌/切歌**：接入酷我车机协议与 `com.byd.action.AUTOVOICE_*` 广播。

> 注意：DiLink 的"默认音乐播放器"列表由比亚迪系统自己维护（酷狗/QQ/网易云等白名单），
> 第三方 app 无法仅靠清单声明强制进入该列表。见文末「关于默认音乐」一节。

---

## 一、改了哪些东西

### 1. 依赖补丁：修复 MediaSession 能力声明

`node_modules/react-native-track-player`（lyswhut fork）创建 MediaSession 时只打开了
`FLAG_HANDLES_QUEUE_COMMANDS`，由此带来三个车机上的实际问题：

| 现象 | 原因 |
| --- | --- |
| 方向盘/蓝牙按键完全没反应 | 会话没有 `FLAG_HANDLES_MEDIA_BUTTONS`，系统不会把媒体键投递给它 |
| 暂停后按键失效 | `setActive(false)` 在暂停时被调用，会话不再是"当前媒体会话" |
| 点车机媒体卡片不回到 app | 没有 `setSessionActivity` |

修改（`scripts/patch-track-player.js`，npm install 后自动执行、可重复执行）：

- `session.setFlags(FLAG_HANDLES_MEDIA_BUTTONS | FLAG_HANDLES_TRANSPORT_CONTROLS | FLAG_HANDLES_QUEUE_COMMANDS)`
- `session.setSessionActivity(内容点击 PendingIntent)`
- `session.setMediaButtonReceiver(MediaButtonReceiver.buildMediaButtonPendingIntent(..., ACTION_PLAY_PAUSE))`
- `setActive(false)` 时不再真正失活（服务存活期间保持 active，销毁时 `session.release()` 照常执行）

### 2. 原生车机模块 `cn.toside.music.mobile.car`

| 文件 | 作用 |
| --- | --- |
| `MediaKeyReceiver.java` | 导出接收 `ACTION_MEDIA_BUTTON`，priority 1000，高于库自带接收器；处理完 `abortBroadcast()` 防止一次按键执行两遍（双跳歌） |
| `MediaKeyRouter.java` | 三级兜底投递：① 直接投递给本 app 的活动 MediaSession ② 交给 RNTP 的 `MusicService` ③ 冷启动时带动作拉起界面 |
| `CarMediaBrowserService.java` | 声明 `android.media.browse.MediaBrowserService`，让车机媒体源能枚举到本 app；浏览会话不设为 active，不会抢方向盘按键 |
| `CarMediaModule.java` | JS 桥接：读取冷启动动作、车机信息自检、开机自启开关、跳系统默认应用设置 |
| `BootReceiver.java` | 可选开机自启（默认关闭，用 adb 打开），另提供 `SET_AUTO_START` 广播 |
| `MediaKeyReceiver` / `BootReceiver` 清单项 | `AndroidManifest.xml` 中注册，新增 `RECEIVE_BOOT_COMPLETED` 权限 |

### 3. 清单补齐的媒体声明

- `android.intent.action.MUSIC_PLAYER`（`category.DEFAULT`，priority 90）—— 系统"默认音乐应用"候选枚举
- 既有的 `category.APP_MUSIC`、`MUSIC_PLAYER`、`audio/*` 的 `VIEW` 过滤器保留
- `MediaBrowserService`（`android.media.browse.MediaBrowserService`）

### 4. JS 层

- `src/plugins/car/index.ts`：把媒体键动作映射到 `play/pause/play_pause/next/prev/stop`；
  app 冷启动时通过 `getPendingAction()` 补执行一次，热启动走 `CarMediaKey` 事件
- `src/core/init/index.ts`：播放器初始化后调用 `initCarMedia()`

---

### 5. 比亚迪语音（小迪）接入

移植自 lx-music-Byd / ddmusic 的语音模块，目录 `cn.toside.music.mobile.voice`：

| 文件 | 作用 |
| --- | --- |
| `VoiceRegistrar.java` | 向 `com.byd.autovoice` 注册本 app 为可控音乐应用（`com.byd.action.FUNCTION_UPDATE`，附带本 app 的 MusicService 组件名） |
| `VoiceReceiver.java` | 收 `cn.kuwo.kwmusicauto.action.*`（酷我车机协议）与 `com.byd.action.AUTOVOICE_*`，解析歌曲名/歌手，转成 JS 事件 |
| `VoiceRelayActivity.java` | 语音拉起用的透明中转 Activity（`STARTAPP`/`PLAY_MUSIC` 等带 `LAUNCHER` 分类的 intent 必须由 Activity 承接） |
| `VoiceStateReporter.java` | 向 `com.byd.autovoice` 上报播放状态/歌名/歌手（`NOTIFY_AUTOVOICE_CURRENT_STATE`） |
| `VoicePendingStore.java` | 冷启动时缓存一条待执行语音指令，JS 启动后消费 |
| `VoiceModule.java` | JS 桥：消费待执行指令、上报状态、提示开关、重新注册 |

JS 侧：

- `src/core/init/voiceCommand.ts`：`searchPlay`（"播放周杰伦的晴天"）、`player`（下一首/暂停/继续）、
  `playFavorite`（播放我喜欢）、`continuePlay`、`openApp`，带播放器异常时自动重建（`TrackPlayer.destroy()` + `initial()`）
- `src/core/init/deeplink/musicAction.js`：语音点歌优先走自定义源，找不到时回退到内置搜索源，并把结果放进临时列表播放
- `src/plugins/player/service.ts`：播放状态变化时上报给车机
- 设置 → 播放 → “语音提示”可关掉语音操作时的 Toast

支持的语音说法（取决于车机固件）：

```text
播放音乐 / 继续播放            → 继续上次播放
播放周杰伦的歌 / 播放稻香       → 搜索并播放
下一首 / 上一首 / 暂停 / 继续   → 播放控制（部分固件走 cn.kuwo...MEDIA_BUTTON 的 EXTRA 字段）
播放我喜欢的音乐               → 播放“我喜欢”列表
打开洛雪音乐                  → 打开 app
```

## 二、编译

```bash
npm install                 # 会自动执行 scripts/patch-track-player.js
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
# 产物：android/app/build/outputs/apk/release/BydLX-v0.1.0-arm64-v8a.apk
```

### 关键：让车机"默认音乐"能选到它

比亚迪的默认音乐列表是**按包名白名单**判断的，所以社区通行做法是把包名伪装成白名单里的车机版音乐应用：

```bash
# 伪装成网易云音乐车机版（最常被小迪识别的包名）
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a -PtestAppId=com.netease.cloudmusic.iot
```

- 该包名与真正的网易云车机版冲突，二者只能装一个；
- 装好后在 桌面「小迪」→ 默认音乐播放器 里就能选到"洛雪音乐"；
- 不传 `-PtestAppId` 时包名保持 `cn.toside.music.mobile`，适合只做本地播放/自用测试。

签名用的是本仓库本地生成的 `android/app/lxmusic-byd.keystore`（CI 里由 secrets 还原为同名文件）（口令见 `android/app/keystore.properties`，
两者都被 .gitignore 忽略，重新 clone 后需要自己生成）（口令见 `android/app/keystore.properties`），
只适合自用/侧载；要上架或长期维护请换成自己的签名。

---

## 三、车机上怎么用

1. U 盘或浏览器下载 APK 安装（DiLink 允许安装第三方 apk）。
2. 打开桌面「极速模式」→ 白名单里把 **LX Music** 加进去（不加会被系统清后台，媒体键会断）。
3. 打开桌面「禁止自启动」→ 把 **LX Music** 的开关**关掉**（关掉 = 允许自启）。
4. 需要在车机设置里允许 LX Music 的通知权限（媒体通知就是方向盘控制的载体）。
5. 播放一首歌后按方向盘 ▶/⏸、上一首/下一首验证。

### 可选：开机自启（上车直接按方向盘就能播）

默认关闭。打开方式：

```bash
adb shell am broadcast -a cn.toside.music.mobile.SET_AUTO_START --ez enable true
```

---

## 四、自检（接车机上 adb 后）

```bash
# 1. 会话是否注册、是否 active、有没有媒体键能力
adb shell dumpsys media_session | grep -A 12 "cn.toside.music.mobile"

# 2. 系统是否把本 app 当成音乐应用
adb shell cmd package query-activities -a android.intent.action.MUSIC_PLAYER | grep cn.toside

# 3. 媒体键有没有进来（按一下方向盘按键，看日志）
adb logcat -s LXMusicCar:I

# 4. 车机媒体源是否认识本 app
adb shell dumpsys package cn.toside.music.mobile | grep -i mediabrowser
```

`dumpsys media_session` 里应能看到：

- `state=PlaybackState {state=3(...)}`（播放中）
- `active=true`
- `flags=...` 包含 media button 能力

如果按键日志里 **完全没有** `收到媒体键广播`，说明该固件走的是系统 MediaSession 直投（路径①），
只要 `dumpsys` 里会话是 active 的，按键就应该生效；若仍无效，多半是被系统"当前媒体会话"抢到了别的播放器，
需要先把 LX Music 停在其他播放器的状态（或让默认音乐指向它）。

---

## 五、关于"默认音乐"

DiLink 的默认音乐设置（桌面「小迪」→ 默认音乐播放器）只列举比亚迪白名单里的包名，
第三方 apk 即使完整声明了 `APP_MUSIC` / `MUSIC_PLAYER` / `MediaBrowserService`，也**不保证**出现在该列表里。
当前可用的三条路：

1. **首选**：用 `-PtestAppId=com.netease.cloudmusic.iot` 构建（见上文），装完在小迪 → 默认音乐播放器里选择"洛雪音乐"。
2. 若仍不出现：安装社区方案「比亚迪车机音乐助手」把默认音乐指向 LX Music（它做的是代理转发，LX Music 这边不需要额外改动）。
3. 车机已开 ADB/root 的话，可以直接改系统默认音乐配置并把下列包名白名单加进去，再重启媒体服务：
   ```bash
   adb shell dumpsys package cn.toside.music.mobile | head -5   # 确认包名
   adb shell settings list secure | grep -i music               # 找到该固件实际使用的默认音乐键
   adb shell settings put secure <上面查到的键> cn.toside.music.mobile
   ```
   （键名随 DiLink 版本不同，务必先 `settings list` 查出来再改，不要照抄。）

即使"默认音乐"暂时设不上，**方向盘媒体键、蓝牙按键、车机媒体卡片**在 LX Music 是当前活动播放器时都已经可以控制它；
"默认音乐"更多影响的是：小迪语音"播放音乐"、以及车机主动唤起多媒体应用时打开哪个 app。

---

## 六、已知限制

- 方向盘上的「媒体」硬件键（KeyCode 289）由比亚迪系统直接打开自家多媒体应用，普通应用拦不到；
  需要无障碍/root 才能接管。
- 仪表盘歌词/歌名推送走比亚迪私有协议，本改造未涉及；仪表盘一般显示的是 MediaSession 的元数据，
  LX Music 已正常提供 title/artist/artwork，能否显示取决于车机固件。
- 未在本机实车验证，所有改动基于 Android 标准媒体框架 + DiLink 已知行为；
  上车后按第四节自检命令抓一次日志，若某条通路不生效可以据此精确定位。
