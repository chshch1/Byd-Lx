package cn.toside.music.mobile.voice;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** DiLink 100 新版小迪语音广播入口。 */
public class BydVoiceReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    BydDilinkVoice.handleBroadcast(context, intent);
  }
}
