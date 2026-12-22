package cn.toside.music.mobile.car;

import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

/**
 * 开机自启（可选）。
 *
 * 比亚迪车机上还要关掉桌面里的"禁止自启动"，否则这条广播不会送到本 app。
 * 默认关闭，避免每次上电都弹界面；需要"上车就能按方向盘播放"时可打开：
 *   adb shell am broadcast -a cn.toside.music.mobile.SET_AUTO_START --ez enable true
 */
public class BootReceiver extends BroadcastReceiver {

  public static final String PREF = "lx_car";
  public static final String KEY_AUTO_START = "auto_start_on_boot";
  public static final String ACTION_SET_AUTO_START = "cn.toside.music.mobile.SET_AUTO_START";

  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null) return;
    String action = intent.getAction();

    if (ACTION_SET_AUTO_START.equals(action)) {
      boolean enable = intent.getBooleanExtra("enable", true);
      prefs(context).edit().putBoolean(KEY_AUTO_START, enable).apply();
      Log.i(MediaKeyRouter.TAG, "开机自启已设置为 " + enable);
      return;
    }

    if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
        && !"android.intent.action.QUICKBOOT_POWERON".equals(action)) {
      return;
    }

    if (!prefs(context).getBoolean(KEY_AUTO_START, false)) {
      Log.i(MediaKeyRouter.TAG, "开机广播已忽略（未开启自启）");
      return;
    }

    Log.i(MediaKeyRouter.TAG, "开机广播：准备拉起播放器界面");
    try {
      Intent launch = new Intent(context, cn.toside.music.mobile.MainActivity.class);
      launch.setAction(Intent.ACTION_MAIN);
      launch.addCategory(Intent.CATEGORY_LAUNCHER);
      launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
      launch.setComponent(new ComponentName(context, cn.toside.music.mobile.MainActivity.class));
      context.startActivity(launch);
    } catch (Throwable e) {
      Log.w(MediaKeyRouter.TAG, "开机拉起失败（可能被系统的后台启动限制拦截）: " + e);
    }
  }

  private static SharedPreferences prefs(Context context) {
    return context.getSharedPreferences(PREF, Context.MODE_PRIVATE);
  }
}
