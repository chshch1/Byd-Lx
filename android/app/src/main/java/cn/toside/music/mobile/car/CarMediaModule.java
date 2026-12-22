package cn.toside.music.mobile.car;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;

import java.util.HashMap;
import java.util.Map;

import javax.annotation.Nonnull;
import javax.annotation.Nullable;

/**
 * 车机适配桥接模块。
 *
 * JS 侧主要用于：
 * - app 被媒体键拉起时，读取待执行的动作（play_pause / next / prev ...）
 * - 读取车机信息，便于排查机型兼容问题
 */
public class CarMediaModule extends ReactContextBaseJavaModule {

  public static final String NAME = "CarMediaModule";
  public static final String EXTRA_CAR_ACTION = "lx_car_action";
  public static final String EVENT_KEY = "CarMediaKey";

  private static volatile String pendingAction = null;
  private static ReactApplicationContext reactContext = null;

  public CarMediaModule(ReactApplicationContext context) {
    super(context);
    reactContext = context;
  }

  @Nonnull
  @Override
  public String getName() {
    return NAME;
  }

  /** 由 Activity / 接收器写入待执行动作 */
  public static void setPendingAction(@Nullable String action) {
    pendingAction = action;
  }

  /** app 已在前台时，按键直接以事件形式下发 */
  public static void emitKey(String action) {
    ReactApplicationContext ctx = reactContext;
    if (ctx == null || !ctx.hasActiveCatalystInstance()) return;
    WritableMap map = Arguments.createMap();
    map.putString("action", action);
    ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
        .emit(EVENT_KEY, map);
  }

  @ReactMethod
  public void getPendingAction(Promise promise) {
    promise.resolve(pendingAction);
  }

  @ReactMethod
  public void clearPendingAction() {
    pendingAction = null;
  }

  @ReactMethod
  public void setAutoStartOnBoot(boolean enable) {
    getReactApplicationContext()
        .getSharedPreferences(BootReceiver.PREF, Context.MODE_PRIVATE)
        .edit()
        .putBoolean(BootReceiver.KEY_AUTO_START, enable)
        .apply();
  }

  @ReactMethod
  public void getDiagnostics(Promise promise) {
    WritableMap map = Arguments.createMap();
    map.putString("manufacturer", Build.MANUFACTURER);
    map.putString("brand", Build.BRAND);
    map.putString("model", Build.MODEL);
    map.putString("device", Build.DEVICE);
    map.putString("androidVersion", Build.VERSION.RELEASE);
    map.putInt("sdkInt", Build.VERSION.SDK_INT);
    map.putString("packageName", getReactApplicationContext().getPackageName());
    map.putBoolean("autoStartOnBoot", getReactApplicationContext()
        .getSharedPreferences(BootReceiver.PREF, Context.MODE_PRIVATE)
        .getBoolean(BootReceiver.KEY_AUTO_START, false));
    promise.resolve(map);
  }

  /** 打开系统的"默认应用/媒体"设置（不同车机固件入口不同，失败返回 false） */
  @ReactMethod
  public void openDefaultAppSettings(Promise promise) {
    boolean ok = false;
    Context ctx = getReactApplicationContext();
    String[] actions = new String[] {
        "android.settings.MANAGE_DEFAULT_APPS_SETTINGS",
        android.provider.Settings.ACTION_APPLICATION_SETTINGS,
    };
    for (String action : actions) {
      try {
        Intent intent = new Intent(action);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(intent);
        ok = true;
        break;
      } catch (Throwable e) {
        Log.w(MediaKeyRouter.TAG, "打开设置失败: " + action + " " + e);
      }
    }
    promise.resolve(ok);
  }

  @Nullable
  @Override
  public Map<String, Object> getConstants() {
    HashMap<String, Object> constants = new HashMap<>();
    constants.put("ACTION_PLAY_PAUSE", MediaKeyRouter.ACTION_PLAY_PAUSE);
    constants.put("ACTION_PLAY", MediaKeyRouter.ACTION_PLAY);
    constants.put("ACTION_PAUSE", MediaKeyRouter.ACTION_PAUSE);
    constants.put("ACTION_NEXT", MediaKeyRouter.ACTION_NEXT);
    constants.put("ACTION_PREV", MediaKeyRouter.ACTION_PREV);
    constants.put("ACTION_STOP", MediaKeyRouter.ACTION_STOP);
    return constants;
  }

  @ReactMethod
  public void addListener(String eventName) {
    // 兼容 NativeEventEmitter 的订阅接口
  }

  @ReactMethod
  public void removeListeners(Integer count) {
    // 兼容 NativeEventEmitter 的订阅接口
  }
}
