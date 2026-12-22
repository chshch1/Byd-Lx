package cn.toside.music.mobile;

import android.content.Intent;
import android.os.Bundle;

import androidx.annotation.Nullable;

import com.reactnativenavigation.NavigationActivity;

import cn.toside.music.mobile.car.CarMediaModule;
import cn.toside.music.mobile.car.MediaKeyRouter;

/**
 * 车机适配：接管由媒体键/媒体卡片带来的启动意图。
 */
public class MainActivity extends NavigationActivity {

  @Override
  protected void onCreate(@Nullable Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    handleCarIntent(getIntent());
  }

  @Override
  public void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    handleCarIntent(intent);
  }

  private void handleCarIntent(Intent intent) {
    if (intent == null) return;
    String action = intent.getStringExtra(CarMediaModule.EXTRA_CAR_ACTION);
    if (action == null) {
      android.util.Log.i(MediaKeyRouter.TAG, "启动意图不含车机动作: " + intent);
      return;
    }
    android.util.Log.i(MediaKeyRouter.TAG, "启动意图携带车机动作: " + action);
    intent.removeExtra(CarMediaModule.EXTRA_CAR_ACTION);
    CarMediaModule.setPendingAction(action);
    // app 已在前台时事件直接下发；冷启动时 JS 侧用 getPendingAction 兜底读取
    CarMediaModule.emitKey(action);
  }
}
