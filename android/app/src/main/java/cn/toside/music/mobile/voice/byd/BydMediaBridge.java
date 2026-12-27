package cn.toside.music.mobile.voice.byd;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.RemoteException;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * DiLink 100（新版小迪）AUTOVOICE 媒体注册桥。
 *
 * 老协议（com.byd.action.FUNCTION_UPDATE 广播）在新版小迪上不生效，
 * 新版要求应用主动 bind 到 com.byd.autovoice 的 AUTOVOICE_MEDIA_REGISTER 服务，
 * 通过 IBydMediaAIDL.i() 注册包名 + 媒体类型，再由 IBydMediaListener 接指令。
 * 这里同时保留老协议（见 VoiceRegistrar），两种固件都能照顾到。
 */
public final class BydMediaBridge {
  private static final String TAG = "VoiceRegistrar";
  private static final String ACTION_REGISTER = "com.byd.action.AUTOVOICE_MEDIA_REGISTER";
  private static final String DEFAULT_AUTOVOICE_PKG = "com.byd.autovoice";
  /** 音乐类型的 mediaType，汽水音乐车机版注册时用的就是 1001。 */
  private static final int MEDIA_TYPE_MUSIC = 1001;
  public static final String ACTION_CMD = "cn.toside.music.mobile.voice.BYD_AUTOVOICE_CMD";
  public static final String EXTRA_METHOD = "method";
  public static final String EXTRA_PARAMS = "params";

  private static Context appContext;
  private static IBydMediaAIDL service;
  private static IBydMediaCallback callback;
  private static boolean binding;
  private static boolean registered;
  private static final Handler MAIN = new Handler(Looper.getMainLooper());

  private BydMediaBridge() {}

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
      // SystemProperties 非公开 API，取不到就用默认包名
    }
    return DEFAULT_AUTOVOICE_PKG;
  }

  public static void register(final Context context) {
    if (context == null) return;
    if (appContext == null) appContext = context.getApplicationContext();
    MAIN.post(BydMediaBridge::bind);
    // 车机可能比应用晚就绪：启动后再补两次
    MAIN.postDelayed(BydMediaBridge::bind, 5000);
    MAIN.postDelayed(BydMediaBridge::bind, 20000);
  }

  private static void bind() {
    if (appContext == null || binding || service != null) return;
    String target = autovoicePackage();
    Intent intent = new Intent();
    intent.setPackage(target);
    intent.setAction(ACTION_REGISTER);
    try {
      binding = true;
      boolean ok = appContext.bindService(intent, CONN, Context.BIND_AUTO_CREATE);
      Log.d(TAG, "di100 bind -> " + target + " action=" + ACTION_REGISTER + " ok=" + ok);
      if (!ok) binding = false;
    } catch (Throwable t) {
      binding = false;
      Log.w(TAG, "di100 bind failed target=" + target, t);
    }
  }

  private static final ServiceConnection CONN = new ServiceConnection() {
    @Override
    public void onServiceConnected(ComponentName name, IBinder binder) {
      binding = false;
      service = IBydMediaAIDL.Stub.asInterface(binder);
      Log.d(TAG, "di100 connected: " + (name == null ? "?" : name.flattenToShortString()));
      doRegister();
    }

    @Override
    public void onServiceDisconnected(ComponentName name) {
      service = null;
      registered = false;
      binding = false;
      Log.w(TAG, "di100 disconnected: " + (name == null ? "?" : name.flattenToShortString()));
    }

    @Override
    public void onBindingDied(ComponentName name) {
      service = null;
      registered = false;
      binding = false;
      Log.w(TAG, "di100 binding died, rebind");
      MAIN.postDelayed(BydMediaBridge::bind, 3000);
    }

    @Override
    public void onNullBinding(ComponentName name) {
      binding = false;
      Log.w(TAG, "di100 null binding");
    }
  };

  private static void doRegister() {
    if (service == null || registered) return;
    try {
      service.i(appContext.getPackageName(), new int[] {MEDIA_TYPE_MUSIC}, new Listener());
      registered = true;
      Log.d(TAG, "di100 registered pkg=" + appContext.getPackageName()
        + " mediaTypes=[1001] listener=IBydMediaListener");
    } catch (Throwable t) {
      Log.w(TAG, "di100 register failed", t);
    }
  }

  /** 收到指令：打日志、广播给 JS 层，能自己办的直接办（拉起应用），再回执。 */
  private static void dispatch(String method, String params) {
    Log.d(TAG, "di100 cmd method=" + method + " params=" + params);
    if (appContext != null) {
      try {
        Intent intent = new Intent(ACTION_CMD);
        intent.setPackage(appContext.getPackageName());
        intent.putExtra(EXTRA_METHOD, method);
        intent.putExtra(EXTRA_PARAMS, params);
        appContext.sendBroadcast(intent);
      } catch (Throwable ignored) {
      }
    }
    String m = method == null ? "" : method;
    switch (m) {
      case "play":
      case "playRecommend":
      case "playRandom":
      case "playLately":
      case "playFavorite":
      case "playMySongList":
      case "jumpToPlay":
      case "openLately":
      case "openFavorite":
      case "openCollect":
      case "searchMusic":
        launchApp();
        reply(m, 0, new JSONObject());
        return;
      case "getSupportMediaTypes":
        reply(m, 0, jsonArrayWrap(MEDIA_TYPE_MUSIC));
        return;
      case "getPlayStatus":
        reply(m, 0, obj("playStatus", 0));
        return;
      case "getCurPattern":
        reply(m, 0, obj("pattern", 1));
        return;
      case "getPlayTime":
        reply(m, 0, obj("time", 0));
        return;
      default:
        reply(m, 0, new JSONObject());
    }
  }

  private static JSONObject obj(String k, Object v) {
    JSONObject o = new JSONObject();
    try {
      o.put(k, v);
    } catch (JSONException ignored) {
    }
    return o;
  }

  private static JSONObject jsonArrayWrap(int v) {
    JSONObject o = new JSONObject();
    try {
      JSONArray arr = new JSONArray();
      arr.put(v);
      o.put("types", arr);
    } catch (JSONException ignored) {
    }
    return o;
  }

  private static void reply(String action, int code, Object msg) {
    IBydMediaCallback cb = callback;
    if (cb == null) {
      Log.d(TAG, "di100 reply skipped (no callback) action=" + action);
      return;
    }
    JSONObject root = new JSONObject();
    try {
      root.put("action", action);
      root.put("code", code);
      root.put("msg", msg == null ? new JSONObject() : msg);
    } catch (JSONException ignored) {
    }
    try {
      cb.q(action, root.toString());
      Log.d(TAG, "di100 reply " + root);
    } catch (Throwable t) {
      Log.w(TAG, "di100 reply failed action=" + action, t);
    }
  }

  private static void launchApp() {
    if (appContext == null) return;
    try {
      Intent intent = appContext.getPackageManager()
        .getLaunchIntentForPackage(appContext.getPackageName());
      if (intent == null) {
        Log.w(TAG, "di100 launch: no launch intent");
        return;
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
      appContext.startActivity(intent);
      Log.d(TAG, "di100 launch app");
    } catch (Throwable t) {
      Log.w(TAG, "di100 launch failed", t);
    }
  }

  private static final class Listener extends IBydMediaListener.Stub {
    @Override
    public void a(String method, String params) {
      dispatch(method, params);
    }

    @Override
    public void e(String method, String params) {
      dispatch(method, params);
    }

    @Override
    public void m(String method, String params) {
      dispatch(method, params);
    }

    @Override
    public void g(IBydMediaCallback cb) {
      callback = cb;
      Log.d(TAG, "di100 callback received=" + (cb != null) + " sdk=" + Build.VERSION.SDK_INT);
    }
  }
}
