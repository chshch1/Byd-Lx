<div align="center">

<img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="76" height="76" alt="BydLX Logo" />

# 洛雪音乐 · BydLX

<p align="center">
  <strong>比亚迪 DiLink 车机版音乐播放器 · 默认音乐 / 方向盘切歌 / 小迪语音点歌</strong>
</p>

<p align="center">
  <a href="https://github.com/chshch1/Byd-Lx/releases/latest">
    <img src="https://img.shields.io/github/v/release/chshch1/Byd-Lx?label=Release&color=006874&logo=github&style=flat" alt="Release" />
  </a>
  <a href="https://developer.android.com">
    <img src="https://img.shields.io/badge/Platform-DiLink%20%2F%20Android%20%E8%BD%A6%E6%9C%BA-3DDC84?style=flat&logo=android" alt="Platform" />
  </a>
  <a href="https://reactnative.dev">
    <img src="https://img.shields.io/badge/React%20Native-0.73-61DAFB?style=flat&logo=react" alt="React Native" />
  </a>
  <a href="https://github.com/chshch1/Byd-Lx/blob/master/LICENSE">
    <img src="https://img.shields.io/badge/License-Apache--2.0-E91E63?style=flat" alt="License" />
  </a>
</p>

</div>

---

## 📖 项目简介

**洛雪音乐（BydLX）** 是基于官方 [lx-music-mobile](https://github.com/lyswhut/lx-music-mobile) v1.9.4 二次开发的车机版本，解决官方版装进比亚迪 DiLink 后「能被点开、但不被系统当成音乐应用」的问题：不会出现在默认音乐列表里，方向盘媒体键按了没反应，喊小迪点歌也没人应答。

- **默认音乐**：包名伪装成 `com.netease.cloudmusic.iot`（网易云车机版），配合 `MUSIC_PLAYER` / `APP_MUSIC` 意图过滤器进入系统默认音乐候选列表。
- **方向盘切歌**：补上 `react-native-track-player` 缺失的 MediaSession 配置（`FLAG_HANDLES_MEDIA_BUTTONS`、`setSessionActivity`、暂停时不注销会话），并新增原生媒体键接收器，上一个 / 下一个 / 暂停 / 播放直接生效。
- **小迪语音点歌**：移植社区已被实车验证的 AUTOVOICE 协议（注册 `com.byd.autovoice`、监听 `com.byd.action.AUTOVOICE_SEARCH`、播放状态回传），语音说“放首歌”即由本应用搜索并播放。
- **升级自持**：版本检查与 APK 下载都指向本仓库，不再连上游。

---

## 🆕 v0.2.10 更新要点

跟上官方洛雪音乐 **v1.9.5**：修复网易云音乐（wy）歌曲搜索为空。

- 搜索接口由 `/api/search/song/list/page` 改为 `/api/search/song/page`；
- 返回列表项由 `item.baseInfo.simpleSongData` 改为直接取 `item.baseInfo`。

上游 v1.9.5 除此修复与版本日志外没有其他代码改动，车机二开功能不受影响。

## 🆕 v0.2.9 更新要点

WebDAV 同步现在把**自定义音源**一起带走：音源列表和每个音源的脚本正文都写进 `lx-music-data.json` 的 `userApi` 段。

- 两边都有音源时按 id 并集合并，同 id 冲突以本机为准，本机脚本为空才用另一台的；
- 同步完成后自动刷新音源列表，并重新加载当前选中的那个音源，不用重启应用；
- 老版本上传的文件没有 `userApi` 段，读到时不动本机音源，避免被清空。

## 🆕 v0.2.8 更新要点

DiLink 100（新版小迪）不吃老的 `com.byd.action.FUNCTION_UPDATE` 广播，这次补上它要的 AIDL 通道：

- 进程启动后 bind `com.byd.autovoice` 的 `com.byd.action.AUTOVOICE_MEDIA_REGISTER`；
- 用 `IBydMediaAIDL.i(包名, [1001], listener)` 注册（1001 = 音乐），监听 `IBydMediaListener` 的 a/e/m 三个回调；
- 收到 `play` / `searchMusic` / `openFavorite` 之类指令即拉起主界面，并通过 `IBydMediaCallback.q` 回 `{"action","code","msg"}`；
- 所有指令与回执都打在 `VoiceRegistrar` 标签下：`adb logcat -s VoiceRegistrar`。

老固件（DiLink 3.0/4.0）仍走原来的广播注册，互不影响。

## 🆕 v0.2.7 更新要点

- **小迪注册改为照汽水音乐车机版的形状**：之前 `EXTRA_SERVICE_NAME` 填的是播放服务（RNTP 的 `MusicService`），小迪按这个名字 `startService` 并不会把界面带到前台。现在新增专用唤醒服务 `BydVoiceWakeService`（`exported`、`onBind` 返回 null、`onStartCommand` 拉起主界面后 `stopSelf`），注册时同时发两条：一条旧的播放服务格式（老固件不回退）、一条指向唤醒服务（对照汽水音乐 `BYDDLink4VoiceWakeService`）。
- `ISCONTROL` 改为大写 `TRUE`（与汽水音乐一致），目标包名改为读取系统属性 `persist.sys.autovoice.pkgName`，读不到才用 `com.byd.autovoice`。
- 新增 `VoiceRegisterResultReceiver` 监听 `com.byd.action.FUNCTION_UPDATE_RESULT`，注册结果（code / message）会打进日志，便于用 `adb logcat -s VoiceRegistrar` 判断到底注册上没。

---

## 🆕 v0.2.6 更新要点

- **修复「设为默认音乐后，喊小迪『播放音乐』仍打开车机自带音乐」**：小迪的第三方音乐白名单（`ThirdMusicDaoManger`）不是读系统设置，而是靠应用主动广播 `com.byd.action.FUNCTION_UPDATE` 注册，且这份注册表在重装、清数据、车机重启后会丢。原来只在 AppState 变 active 时注册，冷启动时 AppState 初始就是 active、不会触发事件，等于从来没注册过。现在 `MainApplication.onCreate()` 每次进程启动都补注册一次，JS 初始化时也补一次。
- 注册用显式广播（`setPackage("com.byd.autovoice")`），不受 Android 8+ 隐式广播限制。

---

## 🆕 v0.2.5 更新要点

- **同步不再弹选择框，默认自动合并**：本机与 WebDAV 两边都改过时，原来会弹「合并 / 覆盖 / 取消」让你选，现在直接并集合并并回写 WebDAV。合并只增不删，同一条目冲突以本机为准，歌单名与来源按最近修改时间取较新的一方。
- 想要覆盖而不是合并时，仍可用设置页的「导出 / 导入」按钮（各自只弹一个确认框）。

---

## 🆕 v0.2.4 更新要点

- **修复 WebDAV 备份互相清空**：`恢复本地 / 恢复远程` 之前会在恢复前把另一半备份写成空，用过一次另一个按钮就永久失效。现在恢复前保留远端备份原文，「恢复远程」同时把同步状态对齐到远端，不会再被下次同步判成两端都改过。
- **媒体键不再抢别人的按键**：`MediaKeyReceiver` 原来对所有 `ACTION_MEDIA_BUTTON` 都 `abortBroadcast()`，本应用没在播放时也会吞掉原厂音乐 / 收音机的按键。现在只有本应用为活跃媒体会话时才拦截，其余情况放行。
- **补丁失败即中断构建**：`patch-track-player.js` 匹配不到上游代码时由 `console.warn` 改为直接退出非 0，避免产出「能装但车机键失效」的包。
- **清理**：删除已无引用的 `src/plugins/sync/client`（6 文件）；删除含 RSA 私钥的上游调试脚本 `test.js`；`package.json` 的 repository / homepage / bugs / author 改回本仓库；`version.js` 去掉算了不用的 ABI 选择逻辑。
- **文档对齐**：README 的工作流名改为实际的 `build-apk.yml`；CI 与本地的 keystore 统一为 `lxmusic-byd.keystore`；FAQ 重写为车机版常见问题；CHANGELOG 增加车机版变更表。

---

## 🆕 v0.2.3 更新要点

- **真正根因**：宿主预加载脚本 `android/app/src/main/assets/script/user-api-preload.js` 的 `allSources` 是写死的白名单，脚本上报的 `qs`（汽水）在初始化阶段就被丢掉，所以界面显示「初始化成功」但 `global.lx.apis` 里永远没有汽水。已把 `qs` / `qishui` 加入 `allSources`，并补上对应 `supportQualitys`（128k）与 `supportActions`（musicUrl / lyric / pic）。

---

## 🆕 v0.2.2 更新要点

- **修复汽水音乐完全放不出来**：汽水取链失败后走换源，但换源候选会被「当前选中音源的支持性」检查整批丢掉（酷我/酷狗/QQ/咪咕都没登记在当前音源里），于是一首都不剩。现在只要任一已启用脚本登记过该源就算支持；脚本里 `qs` 与应用内部 `qishui` 的键互相补齐。
- **汽水取链四级兜底**：音源脚本 → 内置曲目详情接口 → 严格换源（歌名+歌手+时长）→ 同名放宽换源（搜索结果最接近的同名曲，只保留该曲真正有的音质，脚本结果无音质信息时按 128k 兜底）。
- **报错不再误导**：区分「未启用脚本」「脚本未取到」「没换到同曲」三种情况，提示压在 14 字内。

---

## 🆕 v0.2.1 更新要点

- **修复切歌时插播车机音乐**：切歌不再调用 `TrackPlayer.stop()`（那会释放音频焦点、让 MediaSession 失活，车机默认音乐联动就把原厂音乐拉起来放几秒），改为 `pause()` 保持焦点与会话；起播也从 `pause → seek → play` 简化为 `seek → play`。
- **同步按钮合并一行**：测试 / 导出 / 导入 / 恢复本地 / 恢复远程。

---

## 🆕 v0.2.0 更新要点

- **WebDAV 数据同步**：设置 → 数据同步里填 WebDAV 地址 / 账号 / 密码 / 远程目录，列表与「不喜欢」存成一个 `lx-music-data.json` 放在远端，多台设备共用一份。三个按钮：**测试**（校验连通与文件是否存在）、**导出**（本机覆盖远程）、**导入**（远程覆盖本机），另有 **恢复本地 / 恢复远程** 回滚到上次同步前的状态，覆盖前自动留备份，冲突时走原有合并窗口。
- **移除自建同步服务**：原 lxserver + WebSocket 同步入口下线，同步只走 WebDAV。
- **桌面歌词多行**：设置里关掉「单行歌词」、把「最大行数」调到 3，桌面歌词即显示 3 行（多行模式为普通文本，无逐字高亮）。
- **界面微调**：设置页「自定义源」提到「基本设置」之前；搜索页「历史搜索」移到「热门搜索」之上。

---

## 🆕 v0.1.0 更新要点

- **版本从零起算**：应用名改为「洛雪音乐」/ `BydLX`，versionName `0.1.0`、versionCode 1（白名单包名版经 `-PtestAppId` 偏移为 1003），与上游 v1.9.x 版本线彻底分开。
- **首个车机能力打包**：默认音乐意图、媒体键接收器、`MediaBrowserService`、开机自启、语音广播接收器全部进包。
- **白名单包名优先**：Release 只提供 `BydLX-v0.1.0.apk`（`com.netease.cloudmusic.iot`），装完即在系统默认音乐列表可选。
- **升级地址改为本仓库**：`src/utils/version.js` 用 `UPDATE_REPO = 'chshch1/Byd-Lx'`，信息取 `publish/version.json`，整包取 `releases/download/v{version}/BydLX-v{version}.apk`。

---

## ✨ 功能

### 官方能力（原样保留）

- 在线搜索聚合、歌单、排行榜、我的列表、试听列表、歌词与桌面歌词、自定义源、备份恢复。
- 播放器基于 `react-native-track-player`（lyswhut fork）+ ExoPlayer，支持通知栏控制与蓝牙歌词。

### 新增：汽水音乐（本仓库改动）

内置源在官方五个（酷我 / 酷狗 / QQ / 网易 / 咪咕）之外增加**汽水音乐**：

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 排行榜 | ✅ | 热歌榜 / 新歌榜 / 欧美榜，各 50 首，取自发现页 `discover_top_song_list` 块 |
| 歌单广场 / 推荐歌单 | ✅ | `/luna/discover/mix`，接口只给第一页 |
| 歌单详情 | ✅ | `/luna/playlist/detail`，游标分页（`cursor` + `session_id`） |
| 歌曲搜索 | ✅ | 车机 Luna 开放平台 `/search/`，游客令牌，免登录 |
| 歌单搜索 | ✅ | 同上，`search_type=playlist` |
| 播放 | ⚠️ 走兜底 | 汽水没有洛雪原生播放位：自定义音源脚本声明了 `qishui` 才去取链，否则按歌名 + 歌手换源到其它平台 |

### 车机适配（本仓库改动）

| 目标 | 原版行为 | 本版实现 |
| --- | --- | --- |
| 设为默认音乐 | 仅声明为普通播放器 | 包名白名单 + `MUSIC_PLAYER`/`APP_MUSIC` 意图过滤器，进系统默认音乐候选 |
| 方向盘切歌 | MediaSession 未声明媒体键能力，按键不会被投递 | RNTP 补丁声明 `FLAG_HANDLES_MEDIA_BUTTONS` + `MediaKeyRouter` 原生分发到 JS |
| 通知栏/锁屏恢复 | 暂停时 `setActive(false)`，会话注销 | 补丁改为暂停保持会话活跃，媒体键随时可唤醒 |
| 语音点歌 | 无 | `VoiceReceiver` 监听 `com.byd.action.AUTOVOICE_SEARCH` 等广播，转 JS 搜索并播放，回传 `NOTIFY_AUTOVOICE_CURRENT_STATE` |
| 开机可用 | 无 | `BootReceiver` 处理 `BOOT_COMPLETED`，恢复播放服务注册 |
| 车机端点击 | 无 | `MainActivity` 处理 `onNewIntent` 车机动作（播放/暂停/搜索） |

### 语音协议（移植自社区二开）

- 酷我车机协议：`cn.kuwo.kwmusicauto.action.*`
- 比亚迪语音：`com.byd.action.AUTOVOICE_*`，向 `com.byd.autovoice` 注册并上报当前播放状态
- 设置项：设置 → 播放设置 → 「语音提示」开关（是否播报语音应答）

---

## 🏗️ 目录结构

```text
Byd-Lx/
├── android/app/src/main/
│   ├── AndroidManifest.xml       默认音乐意图、媒体键、MediaBrowser、语音与开机广播声明
│   ├── java/cn/toside/music/mobile/
│   │   ├── car/                  车机层：MediaKeyRouter、MediaKeyReceiver、CarMediaBrowserService、CarMediaModule(Package)、BootReceiver
│   │   ├── voice/                语音层（移植）：VoiceReceiver、Registrar、RelayActivity、Settings、PendingStore、Module、Event、StateReporter、WakeReceiver、Package
│   │   ├── MainActivity.java     车机 onNewIntent / onCreate 动作处理
│   │   └── MainApplication.java  注册 CarMediaPackage + VoicePackage
│   └── res/values/strings.xml    应用名「洛雪音乐」
├── scripts/patch-track-player.js RNTP 补丁（媒体键能力、会话保活、session activity）
├── src/
│   ├── plugins/car/index.ts      车机桥接（媒体键事件 → 播放控制）
│   ├── core/init/voiceCommand.ts 语音指令处理
│   ├── utils/nativeModules/voice.ts 语音原生模块封装
│   ├── core/init/deeplink/musicAction.js 外部/语音搜索动作
│   └── utils/version.js          升级检查与下载地址（本仓库）
├── publish/version.json          升级信息文件
├── doc/BYD-DILINK.md             车机适配说明、构建参数、自检命令、已知限制
├── metro.config.js               Metro 排除原生目录（inotify 上限低的环境必需）
└── .github/workflows/build-apk.yml 出包工作流（workflow_dispatch / v* tag）
```

---

## 🛠️ 技术栈

| 模块 | 方案 |
| :--- | :--- |
| 框架 | React Native 0.73（TypeScript + JavaScript 混编） |
| 播放 | `react-native-track-player`（lyswhut fork，已打补丁）+ ExoPlayer |
| 车机 | Android 原生 Java：`MediaSessionManager`、`MediaSession`、`MediaBrowserService`、`BroadcastReceiver` |
| 构建 | Gradle 8.8 + AGP 8.6.1 + JDK 17，`compileSdk 36` / `minSdk 21` / `targetSdk 29` |
| 打包 | `-PreactNativeArchitectures=arm64-v8a`（车机几乎只用 arm64，控制体积） |
| 签名 | 本地 `android/app/lxmusic-byd.keystore`（不入库），口令与别名均为 `lxmusicbyd` |
| 升级 | `publish/version.json` + GitHub Release 资产 `BydLX-v{version}.apk` |

---

## 🚀 构建与运行

```bash
# 环境（本机已验证）
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk && export ANDROID_SDK_ROOT=$ANDROID_HOME

cd android

# 白名单包名版（进默认音乐列表，Release 用的就是这个）
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a \
  -PtestAppId=com.netease.cloudmusic.iot

# 标准包名版（cn.toside.music.mobile，与白名单版互斥安装）
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

产物：`android/app/build/outputs/apk/release/BydLX-v0.2.10-arm64-v8a.apk`。

低配构建机上可能遇到的两个坑（仓库内已修）：

- **RN 自动链接超时**：`node cli.js config` 过慢时 Gradle 报 `ReactNativeModules$_getReactNativeConfig_closure17`，可把配置预生成到 `android/autolinking.rnconfig.json`（已在 `.gitignore`）。
- **Metro 监听超限**：`ENOSPC: System limit for number of file watchers reached`，已通过 `metro.config.js` 的 `resolver.blockList` 排除 `node_modules/*/{android,ios,windows}`、`android/build`、`.git`。

---

## 📦 安装与车机设置

1. 下载 `BydLX-v0.2.10.apk`，车机端用 U 盘或浏览器安装（需允许未知来源）。
2. 首次打开后进「设置 → 播放设置」，按需开启「语音提示」。
3. 系统「默认音乐」/「媒体」设置里选择「洛雪音乐」——若列表里没有，重启一次车机再找（包名白名单需要开机扫描）。
4. 方向盘：上一曲 / 下一曲 / 暂停 / 播放直接生效；车机上的硬件「媒体」键被 BYD 窗口管理器拦截，普通应用无法接管。
5. 验证安装状态：

```bash
adb shell dumpsys package com.netease.cloudmusic.iot | grep -E "versionName|MUSIC_PLAYER"
adb shell dumpsys media_session | grep -i lxmusic
```

---

## 🔗 关联仓库

- [lyswhut/lx-music-mobile](https://github.com/lyswhut/lx-music-mobile)：上游项目（本仓库基于 v1.9.4）。
- [heyuzaixian1-cell/lx-music-Byd](https://github.com/heyuzaixian1-cell/lx-music-Byd)：社区比亚迪二开，语音协议与白名单包名思路来源。
- [XuMaoyin/ddmusic](https://github.com/XuMaoyin/ddmusic)：上述项目 BYD 部分的原始实现（酷我车机协议 + AUTOVOICE）。
- [chshch1/TV-Store](https://github.com/chshch1/TV-Store)、[chshch1/TV-Launcher](https://github.com/chshch1/TV-Launcher)：同作者的车机 / TV 侧项目。

---

## ⚠️ 免责声明

本项目仅为个人车机自用而做的适配，不内置任何音乐内容，在线播放能力取决于用户自行配置的音源与网络环境；伪装包名只为进入车机默认音乐列表，请自行评估安装风险，与汽车厂商、网易云音乐及上游作者无关。

## 📄 许可证

[Apache License 2.0](LICENSE)，与上游 lx-music-mobile 一致。

## 📚 更多文档

- [doc/BYD-DILINK.md](doc/BYD-DILINK.md)：车机适配全量改动清单、构建参数、车机侧配置与已知限制。
