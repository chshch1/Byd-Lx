package cn.toside.music.mobile.voice;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.util.Log;

/**
 * 小迪语音「唤醒服务」。
 *
 * 对照汽水音乐车机版（com.luna.music.car 1.2.28）的做法：向 com.byd.autovoice 注册
 * 第三方音乐白名单时，EXTRA_SERVICE_NAME 填的不是播放服务，而是一个只负责把界面
 * 拉起来的空服务（BYDDLink4VoiceWakeService）。小迪说「播放音乐」时会 startService
 * 这个组件，服务里打开 MainActivity 后立即 stopSelf，不碰播放状态、不占音频焦点。
 *
 * 本类就是洛雪音乐这边的对应实现：onBind 返回 null，onStartCommand 拉起主界面后自尽。
 */
public class BydVoiceWakeService extends Service {
  private static final String TAG = "BydVoiceWake";

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    Log.d(TAG, "wake service start, intent=" + intent);
    openMainPage();
    stopSelf(startId);
    return START_NOT_STICKY;
  }

  private void openMainPage() {
    try {
      Context ctx = getApplicationContext();
      Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
      if (launch == null) {
        Log.w(TAG, "launch intent is null");
        return;
      }
      launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
      ctx.startActivity(launch);
      Log.d(TAG, "open main page");
    } catch (Exception e) {
      Log.w(TAG, "open main page failed", e);
    }
  }
}
