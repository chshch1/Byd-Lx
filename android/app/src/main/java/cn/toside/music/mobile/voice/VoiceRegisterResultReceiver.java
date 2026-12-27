package cn.toside.music.mobile.voice;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

/**
 * 小迪收到 FUNCTION_UPDATE 注册后会回一条 com.byd.action.FUNCTION_UPDATE_RESULT。
 * 这里只做日志留痕，方便用 `adb logcat -s VoiceRegistrar` 判断注册到底成没成。
 */
public class VoiceRegisterResultReceiver extends BroadcastReceiver {
  private static final String TAG = "VoiceRegistrar";

  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null) return;
    StringBuilder sb = new StringBuilder("function update result, action=").append(intent.getAction());
    Bundle extras = intent.getExtras();
    if (extras != null) {
      for (String key : extras.keySet()) {
        Object value;
        try {
          value = extras.get(key);
        } catch (Exception e) {
          value = "<unreadable>";
        }
        sb.append(", ").append(key).append('=').append(value);
      }
    }
    Log.d(TAG, sb.toString());
  }
}
