package cn.toside.music.mobile.voice;

import android.content.Context;
import android.content.Intent;
import android.util.Log;

public final class VoiceRegistrar {
  private static final String TAG = "VoiceRegistrar";
  private static final String ACTION_FUNCTION_UPDATE = "com.byd.action.FUNCTION_UPDATE";
  private static final String DEFAULT_AUTOVOICE_PKG = "com.byd.autovoice";
  private static final String CONTROL_SERVICE = "com.guichaguri.trackplayer.service.MusicService";

  private VoiceRegistrar() {}

  /**
   * 目标包名照汽水音乐车机版的做法从系统属性读，
   * 读不到才用 com.byd.autovoice（部分固件换了包名，写死会静默失败）。
   */
  private static String autovoicePackage() {
    try {
      Class<?> sp = Class.forName("android.os.SystemProperties");
      Object value = sp.getMethod("get", String.class, String.class)
        .invoke(null, "persist.sys.autovoice.pkgName", DEFAULT_AUTOVOICE_PKG);
      if (value instanceof String) {
        String name = ((String) value).trim();
        if (!name.isEmpty()) return name;
      }
    } catch (Throwable ignored) {
      // SystemProperties 不是公开 API，拿不到就用默认包名
    }
    return DEFAULT_AUTOVOICE_PKG;
  }

  public static void register(Context context) {
    if (context == null) return;
    String target = autovoicePackage();
    // 先按旧格式登记一次（EXTRA_SERVICE_NAME = 播放服务），保证老固件行为不回退；
    // 再按汽水音乐车机版的格式登记一次，把 EXTRA_SERVICE_NAME 指向专用唤醒服务，
    // 小迪「播放音乐」时会 startService 它，由它拉起主界面后立即结束。
    send(context, target, context.getPackageName() + "/" + CONTROL_SERVICE, "legacy");
    send(context, target, BydVoiceWakeService.class.getName(), "wake");
  }

  private static void send(Context context, String target, String serviceName, String tag) {
    try {
      Intent intent = new Intent(ACTION_FUNCTION_UPDATE);
      intent.setPackage(target);
      intent.putExtra("EXTRA_PACKAGE_NAME", context.getPackageName());
      intent.putExtra("EXTRA_APPLICATION_TYPE", "MUSIC");
      intent.putExtra("ISCONTROL", "TRUE");
      intent.putExtra("EXTRA_SERVICE_NAME", serviceName);
      context.sendBroadcast(intent);
      Log.d(TAG, "registered(" + tag + "): pkg=" + context.getPackageName() + ", target=" + target + ", service=" + serviceName);
    } catch (Exception e) {
      Log.w(TAG, "register failed(" + tag + ")", e);
    }
  }
}
