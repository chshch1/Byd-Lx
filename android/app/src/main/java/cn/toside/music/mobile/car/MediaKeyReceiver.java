package cn.toside.music.mobile.car;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.view.KeyEvent;

/**
 * 车机/蓝牙媒体键广播入口。
 *
 * 声明在 AndroidManifest 中，priority 高于 react-native-track-player 自带的接收器；
 * 处理完直接 abortBroadcast()，避免同一条按键被处理两次（双跳歌）。
 */
public class MediaKeyReceiver extends BroadcastReceiver {

  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null) return;
    if (!Intent.ACTION_MEDIA_BUTTON.equals(intent.getAction())) return;

    KeyEvent event = intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
    if (event == null) return;

    Log.i(MediaKeyRouter.TAG, "收到媒体键广播 keyCode=" + event.getKeyCode()
        + " action=" + event.getAction() + " repeat=" + event.getRepeatCount());

    // 抬起事件不需要处理，但要一并吞掉，否则后面的接收器还会再执行一次
    if (event.getAction() == KeyEvent.ACTION_UP) {
      try {
        abortBroadcast();
      } catch (Throwable ignored) {
      }
      return;
    }

    MediaKeyRouter.route(context, event);

    try {
      abortBroadcast();
    } catch (Throwable ignored) {
    }
  }
}
