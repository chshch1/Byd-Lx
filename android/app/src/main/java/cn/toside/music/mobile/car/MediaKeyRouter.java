package cn.toside.music.mobile.car;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;
import android.view.KeyEvent;

import androidx.core.content.ContextCompat;
import androidx.media.session.MediaButtonReceiver;

import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaControllerCompat;
import android.support.v4.media.session.MediaSessionManager;
import android.support.v4.media.session.PlaybackStateCompat;

import java.util.List;

/**
 * 车机媒体键路由。
 *
 * BYD DiLink 的方向盘媒体键在不同固件上走两条路：
 * 1. Android 8+ 由系统 MediaSessionService 直接投递给"当前活动的媒体会话"（不需要任何权限，
 *    前提是会话声明了 FLAG_HANDLES_MEDIA_BUTTONS 且保持 active）；
 * 2. 部分固件/蓝牙按键走 ACTION_MEDIA_BUTTON 有序广播，需要有导出的接收器。
 *
 * 这里三条路依次兜底，任意一条成功即返回。
 */
public final class MediaKeyRouter {

  public static final String TAG = "LXMusicCar";
  /** react-native-track-player 的播放服务组件名 */
  private static final String TP_SERVICE = "com.guichaguri.trackplayer.service.MusicService";

  public static final String ACTION_PLAY_PAUSE = "play_pause";
  public static final String ACTION_PLAY = "play";
  public static final String ACTION_PAUSE = "pause";
  public static final String ACTION_NEXT = "next";
  public static final String ACTION_PREV = "prev";
  public static final String ACTION_STOP = "stop";

  private MediaKeyRouter() {
  }

  /** 把系统 KeyCode 归一化为 app 内部动作，不认识的返回 null */
  public static String mapKeyCode(int keyCode) {
    switch (keyCode) {
      case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
      case KeyEvent.KEYCODE_HEADSETHOOK:
        return ACTION_PLAY_PAUSE;
      case KeyEvent.KEYCODE_MEDIA_PLAY:
        return ACTION_PLAY;
      case KeyEvent.KEYCODE_MEDIA_PAUSE:
        return ACTION_PAUSE;
      case KeyEvent.KEYCODE_MEDIA_NEXT:
      case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
        return ACTION_NEXT;
      case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
      case KeyEvent.KEYCODE_MEDIA_REWIND:
        return ACTION_PREV;
      case KeyEvent.KEYCODE_MEDIA_STOP:
        return ACTION_STOP;
      default:
        return null;
    }
  }

  /**
   * 分发一次媒体键事件。
   *
   * @return 是否已经有某个环节真正接手
   */
  public static boolean route(Context context, KeyEvent event) {
    if (event == null) return false;
    if (event.getAction() != KeyEvent.ACTION_DOWN) return true;
    String action = mapKeyCode(event.getKeyCode());
    if (action == null) {
      Log.i(TAG, "忽略未识别的按键 keyCode=" + event.getKeyCode());
      return false;
    }

    // 长按（repeat）只处理第一次，避免 NEXT 连按成快进
    if (event.getRepeatCount() > 0) return true;

    if (dispatchToActiveSession(context, event)) {
      Log.i(TAG, "媒体键已投递给活动会话: " + action);
      return true;
    }
    if (dispatchToPlaybackService(context, event)) {
      Log.i(TAG, "媒体键已投递给播放服务: " + action);
      return true;
    }

    Log.i(TAG, "播放器未运行，改为唤起界面: " + action);
    return launchAppWithAction(context, action);
  }

  /** 路径 1：直接投递给本 app 的活动 MediaSession（进程内的 RNTP 会话） */
  private static boolean dispatchToActiveSession(Context context, KeyEvent event) {
    try {
      MediaSessionManager manager =
          (MediaSessionManager) context.getSystemService(Context.MEDIA_SESSION_SERVICE);
      if (manager == null) return false;

      // getActiveSessions(null) 在同一个 uid 下能看到本 app 自己的会话；
      // 个别固件会直接抛 SecurityException，所以整体兜住。
      List<android.media.session.MediaController> raw = manager.getActiveSessions(null);
      if (raw == null || raw.isEmpty()) return false;

      MediaControllerCompat target = null;
      for (android.media.session.MediaController c : raw) {
        if (c == null || c.getPackageName() == null) continue;
        if (!context.getPackageName().equals(c.getPackageName())) continue;
        MediaControllerCompat compat = new MediaControllerCompat(context, c.getSessionToken());
        if (target == null) target = compat;
        PlaybackStateCompat state = compat.getPlaybackState();
        if (state != null && state.getState() == PlaybackStateCompat.STATE_PLAYING) {
          target = compat;
          break;
        }
      }
      if (target == null) return false;
      return target.dispatchMediaButtonEvent(event);
    } catch (Throwable e) {
      Log.w(TAG, "投递到活动会话失败: " + e);
      return false;
    }
  }

  /** 路径 2：交给 RNTP 的 MusicService（其 onStartCommand 内部用 MediaButtonReceiver 处理） */
  private static boolean dispatchToPlaybackService(Context context, KeyEvent event) {
    try {
      Intent intent = new Intent(Intent.ACTION_MEDIA_BUTTON);
      intent.setClassName(context, TP_SERVICE);
      intent.putExtra(Intent.EXTRA_KEY_EVENT, new KeyEvent(KeyEvent.ACTION_DOWN, event.getKeyCode()));
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        ContextCompat.startForegroundService(context, intent);
      } else {
        context.startService(intent);
      }
      return true;
    } catch (Throwable e) {
      Log.w(TAG, "启动播放服务失败: " + e);
      return false;
    }
  }

  /** 路径 3：app 没在跑，带动作唤起界面，由 JS 层接手 */
  public static boolean launchAppWithAction(Context context, String action) {
    try {
      CarMediaModule.setPendingAction(action);
      Intent intent = new Intent(context, cn.toside.music.mobile.MainActivity.class);
      intent.setAction(Intent.ACTION_MAIN);
      intent.addCategory(Intent.CATEGORY_LAUNCHER);
      intent.putExtra(CarMediaModule.EXTRA_CAR_ACTION, action);
      intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP
          | Intent.FLAG_ACTIVITY_CLEAR_TOP);
      context.startActivity(intent);
      return true;
    } catch (Throwable e) {
      Log.w(TAG, "唤起界面失败: " + e);
      return false;
    }
  }

  /** 读取当前会话的曲目信息，供车机媒体浏览器展示 */
  public static MediaMetadataCompat getCurrentMetadata(Context context) {
    try {
      MediaSessionManager manager =
          (MediaSessionManager) context.getSystemService(Context.MEDIA_SESSION_SERVICE);
      if (manager == null) return null;
      List<android.media.session.MediaController> raw = manager.getActiveSessions(null);
      if (raw == null) return null;
      for (android.media.session.MediaController c : raw) {
        if (c == null || c.getPackageName() == null) continue;
        if (!context.getPackageName().equals(c.getPackageName())) continue;
        MediaControllerCompat compat = new MediaControllerCompat(context, c.getSessionToken());
        MediaMetadataCompat metadata = compat.getMetadata();
        if (metadata != null) return metadata;
      }
    } catch (Throwable e) {
      Log.w(TAG, "读取会话元数据失败: " + e);
    }
    return null;
  }

  /** 触发一次媒体键（供浏览器服务等内部调用） */
  public static void sendKey(Context context, int keyCode) {
    route(context, new KeyEvent(KeyEvent.ACTION_DOWN, keyCode));
  }
}
