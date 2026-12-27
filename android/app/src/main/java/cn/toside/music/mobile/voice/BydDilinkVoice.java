package cn.toside.music.mobile.voice;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Binder;
import android.os.IBinder;
import android.os.IInterface;
import android.os.Parcel;
import android.os.RemoteException;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * DiLink 100 / 新版小迪语音协议适配（AUTOVOICE_MEDIA_REGISTER + AUTOVOICE_COMMON_*）。
 *
 * 协议来自比亚迪车机汽水音乐车机版内置的 com.bydsdk.autovoice SDK：
 * - bindService 到 com.byd.autovoice，Action=com.byd.action.AUTOVOICE_MEDIA_REGISTER
 * - IBydMediaAIDL (com.bydsdk.autovoice.IBydMediaAIDL) 注册本包名与 mediaType=1001(MUSIC)
 * - IBydMediaListener (com.bydsdk.autovoice.IBydMediaListener) 接收 control / operation / query / setCallback
 * - 通过 IBydMediaCallback (com.bydsdk.autovoice.IBydMediaCallback) 或
 *   com.byd.action.AUTOVOICE_COMMON_RESULT 广播回传 {"action":...,"code":0,"msg":...}
 */
public final class BydDilinkVoice {
  private static final String TAG = "BydDilinkVoice";

  public static final String PKG_AUTOVOICE = "com.byd.autovoice";
  public static final String ACTION_MEDIA_REGISTER = "com.byd.action.AUTOVOICE_MEDIA_REGISTER";
  public static final String ACTION_COMMON_CONTROL = "com.byd.action.AUTOVOICE_COMMON_CONTROL";
  public static final String ACTION_COMMON_OPERATION = "com.byd.action.AUTOVOICE_COMMON_OPERATION";
  public static final String ACTION_COMMON_QUERY = "com.byd.action.AUTOVOICE_COMMON_QUERY";
  public static final String ACTION_COMMON_RESULT = "com.byd.action.AUTOVOICE_COMMON_RESULT";

  public static final String EXTRA_CONTROL_METHOD = "EXTRA_COMMON_CONTROL_METHOD";
  public static final String EXTRA_CONTROL_PARAM = "EXTRA_COMMON_CONTROL_PARAM";
  public static final String EXTRA_OPERATION_METHOD = "EXTRA_COMMON_OPERATION_METHOD";
  public static final String EXTRA_OPERATION_PARAM = "EXTRA_COMMON_OPERATION_PARAM";
  public static final String EXTRA_QUERY_METHOD = "EXTRA_COMMON_QUERY_METHOD";
  public static final String EXTRA_QUERY_PARAM = "EXTRA_COMMON_QUERY_PARAM";

  private static final String DESCRIPTOR_AIDL = "com.bydsdk.autovoice.IBydMediaAIDL";
  private static final String DESCRIPTOR_LISTENER = "com.bydsdk.autovoice.IBydMediaListener";
  private static final String DESCRIPTOR_CALLBACK = "com.bydsdk.autovoice.IBydMediaCallback";

  private static final int MEDIA_TYPE_MUSIC = 1001;
  private static final int MEDIA_SOURCE_ONLINE_MUSIC = 12;

  private static final int CODE_SUCCESS = 0;
  private static final int CODE_NOT_SUPPORT = 3;

  private static final int TX_REGISTER_A = 1;
  private static final int TX_REGISTER_E = 2;
  private static final int TX_REGISTER_G = 3;

  private static final int TX_LISTENER_CONTROL = 1;
  private static final int TX_LISTENER_OPERATION = 2;
  private static final int TX_LISTENER_QUERY = 3;
  private static final int TX_LISTENER_SET_CALLBACK = 4;

  private static final int TX_CALLBACK_RESULT = 1;

  private static Context sAppContext;
  private static IBinder sRemote;
  private static IBinder sCallback;
  private static ServiceConnection sConnection;

  private static final Binder LISTENER = new Binder() {
    @Override
    public boolean onTransact(int code, Parcel data, Parcel reply, int flags) throws RemoteException {
      if (code == INTERFACE_TRANSACTION) {
        if (reply != null) reply.writeString(DESCRIPTOR_LISTENER);
        return true;
      }
      if (data == null) return super.onTransact(code, data, reply, flags);
      try {
        data.enforceInterface(DESCRIPTOR_LISTENER);
      } catch (SecurityException e) {
        return false;
      }
      switch (code) {
        case TX_LISTENER_CONTROL:
          handleControl(data.readString(), data.readString());
          if (reply != null) reply.writeNoException();
          return true;
        case TX_LISTENER_OPERATION:
          handleOperation(data.readString(), data.readString());
          if (reply != null) reply.writeNoException();
          return true;
        case TX_LISTENER_QUERY:
          handleQuery(data.readString(), data.readString());
          if (reply != null) reply.writeNoException();
          return true;
        case TX_LISTENER_SET_CALLBACK:
          sCallback = data.readStrongBinder();
          Log.d(TAG, "setCallback: " + sCallback);
          if (reply != null) reply.writeNoException();
          return true;
        default:
          return super.onTransact(code, data, reply, flags);
      }
    }
  };

  static {
    LISTENER.attachInterface(new IInterface() {
      @Override
      public IBinder asBinder() {
        return LISTENER;
      }
    }, DESCRIPTOR_LISTENER);
  }

  private BydDilinkVoice() {}

  public static synchronized void register(Context context) {
    if (context == null) return;
    sAppContext = context.getApplicationContext();
    if (sRemote != null && sRemote.isBinderAlive()) {
      performRegister(sRemote);
      return;
    }
    if (sConnection != null) return;
    try {
      Intent intent = new Intent(ACTION_MEDIA_REGISTER);
      intent.setPackage(PKG_AUTOVOICE);
      sConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
          synchronized (BydDilinkVoice.class) {
            sRemote = service;
            sConnection = null;
            Log.d(TAG, "connected to " + name + ", binder=" + service);
            if (service != null) {
              try {
                service.linkToDeath(new IBinder.DeathRecipient() {
                  @Override
                  public void binderDied() {
                    synchronized (BydDilinkVoice.class) {
                      if (sRemote == service) sRemote = null;
                      sCallback = null;
                    }
                  }
                }, 0);
              } catch (RemoteException ignored) {
              }
              performRegister(service);
            }
          }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
          synchronized (BydDilinkVoice.class) {
            sRemote = null;
            sCallback = null;
          }
          Log.w(TAG, "service disconnected: " + name);
        }
      };
      boolean bound = sAppContext.bindService(
          intent, sConnection, Context.BIND_AUTO_CREATE | Context.BIND_IMPORTANT);
      if (!bound) {
        sConnection = null;
        Log.w(TAG, "bindService returned false for " + PKG_AUTOVOICE);
      }
    } catch (Exception e) {
      sConnection = null;
      Log.w(TAG, "register failed", e);
    }
  }

  private static void performRegister(IBinder remote) {
    if (remote == null || sAppContext == null) return;
    String pkg = sAppContext.getPackageName();
    int[] types = new int[]{MEDIA_TYPE_MUSIC};
    // 三种注册事务依次尝试，兼容不同 DiLink 固件版本
    transactRegister(remote, TX_REGISTER_A, data -> {
      data.writeString(pkg);
      data.writeIntArray(types);
      data.writeStrongBinder(LISTENER);
    }, "A");
    transactRegister(remote, TX_REGISTER_E, data -> {
      data.writeString(pkg);
      data.writeString(null);
      data.writeIntArray(types);
      data.writeStrongBinder(LISTENER);
    }, "E");
    transactRegister(remote, TX_REGISTER_G, data -> {
      data.writeInt(0);
      data.writeString(pkg);
      data.writeIntArray(types);
      data.writeStrongBinder(LISTENER);
    }, "G");
  }

  private interface ParcelWriter {
    void write(Parcel data);
  }

  private static void transactRegister(IBinder remote, int code, ParcelWriter writer, String tag) {
    Parcel data = Parcel.obtain();
    Parcel reply = Parcel.obtain();
    try {
      data.writeInterfaceToken(DESCRIPTOR_AIDL);
      writer.write(data);
      boolean ok = remote.transact(code, data, reply, 0);
      Log.d(TAG, "register " + tag + " transact=" + ok);
    } catch (Exception e) {
      Log.w(TAG, "register " + tag + " failed: " + e.getMessage());
    } finally {
      reply.recycle();
      data.recycle();
    }
  }

  /** 静态广播入口：每次收到指令都自愈重注册，并把指令送进 listener 逻辑。 */
  public static void handleBroadcast(Context context, Intent intent) {
    if (context == null || intent == null) return;
    String action = intent.getAction();
    String method = null;
    String param = null;
    if (ACTION_COMMON_CONTROL.equals(action)) {
      method = intent.getStringExtra(EXTRA_CONTROL_METHOD);
      param = intent.getStringExtra(EXTRA_CONTROL_PARAM);
      handleControl(method, param);
    } else if (ACTION_COMMON_OPERATION.equals(action)) {
      method = intent.getStringExtra(EXTRA_OPERATION_METHOD);
      param = intent.getStringExtra(EXTRA_OPERATION_PARAM);
      handleOperation(method, param);
    } else if (ACTION_COMMON_QUERY.equals(action)) {
      method = intent.getStringExtra(EXTRA_QUERY_METHOD);
      param = intent.getStringExtra(EXTRA_QUERY_PARAM);
      handleQuery(method, param);
    }
    Log.d(TAG, "broadcast action=" + action + " method=" + method + " param=" + param);
    register(context);
  }

  private static void handleControl(String method, String param) {
    if (method == null) return;
    Log.d(TAG, "control method=" + method + " param=" + param);
    Context ctx = sAppContext;
    switch (method) {
      case "play":
        dispatchPlayer(ctx, "MEDIA_PLAY");
        notifyResult(method, CODE_SUCCESS, null);
        break;
      case "pause":
        dispatchPlayer(ctx, "MEDIA_PAUSE");
        notifyResult(method, CODE_SUCCESS, null);
        break;
      case "next":
        dispatchPlayer(ctx, "MEDIA_NEXT");
        notifyResult(method, CODE_SUCCESS, null);
        break;
      case "previous":
        dispatchPlayer(ctx, "MEDIA_PRE");
        notifyResult(method, CODE_SUCCESS, null);
        break;
      default:
        notifyResult(method, CODE_NOT_SUPPORT, "unsupported control: " + method);
        break;
    }
  }

  private static void handleOperation(String method, String param) {
    if (method == null) return;
    Log.d(TAG, "operation method=" + method + " param=" + param);
    Context ctx = sAppContext;
    switch (method) {
      case "searchMusic": {
        String[] query = parseSearchParam(param);
        if (query[0] == null && query[1] == null) {
          notifyResult(method, CODE_NOT_SUPPORT, "empty search keyword");
          return;
        }
        VoiceReceiver.dispatch(ctx, VoiceReceiver.TYPE_SEARCH_PLAY, query[0], query[1], null);
        notifyResult(method, CODE_SUCCESS, null);
        break;
      }
      case "playFavorite":
      case "openFavorite":
      case "openCollect":
        VoiceReceiver.dispatch(ctx, VoiceReceiver.TYPE_PLAY_FAVORITE, null, null, null);
        notifyResult(method, CODE_SUCCESS, null);
        break;
      case "playRecommend":
      case "playLately":
      case "playMySongList":
      case "openLately":
      case "jumpToPlay":
        VoiceReceiver.dispatch(ctx, VoiceReceiver.TYPE_CONTINUE_PLAY, null, null, null);
        notifyResult(method, CODE_SUCCESS, null);
        break;
      default:
        notifyResult(method, CODE_NOT_SUPPORT, "unsupported operation: " + method);
        break;
    }
  }

  private static void handleQuery(String method, String param) {
    if (method == null) return;
    Log.d(TAG, "query method=" + method + " param=" + param);
    int playStatus = VoiceStateReporter.isPlaying() ? 1 : 2;
    switch (method) {
      case "getPlayStatus":
        notifyObject(method, "playStatus", playStatus);
        break;
      case "getPlayState":
        try {
          JSONObject msg = new JSONObject();
          msg.put("playStatus", playStatus);
          msg.put("mediaType", MEDIA_TYPE_MUSIC);
          msg.put("mediaSource", MEDIA_SOURCE_ONLINE_MUSIC);
          notifyResult(method, CODE_SUCCESS, msg);
        } catch (Exception ignored) {
          notifyResult(method, CODE_SUCCESS, null);
        }
        break;
      case "getPlayContent":
        try {
          JSONObject msg = new JSONObject();
          msg.put("name", VoiceStateReporter.getTitle());
          msg.put("artist", VoiceStateReporter.getArtist());
          msg.put("album", "");
          notifyResult(method, CODE_SUCCESS, msg);
        } catch (Exception ignored) {
          notifyResult(method, CODE_SUCCESS, null);
        }
        break;
      case "getPlayTime":
        notifyObject(method, "time", VoiceStateReporter.getPositionMs());
        break;
      case "getSupportMediaTypes":
        notifyArray(method, MEDIA_TYPE_MUSIC);
        break;
      case "getSupportMediaSource":
        notifyArray(method, MEDIA_SOURCE_ONLINE_MUSIC);
        break;
      case "getSupportPatterns":
        try {
          JSONArray patterns = new JSONArray();
          patterns.put("CYCLE");
          patterns.put("LOOP");
          patterns.put("RANDOM");
          notifyResult(method, CODE_SUCCESS, patterns);
        } catch (Exception ignored) {
          notifyResult(method, CODE_SUCCESS, null);
        }
        break;
      case "getCurPattern":
        notifyResult(method, CODE_SUCCESS, "LOOP");
        break;
      default:
        notifyResult(method, CODE_NOT_SUPPORT, "unsupported query: " + method);
        break;
    }
  }

  private static void dispatchPlayer(Context ctx, String action) {
    if (ctx == null) return;
    VoiceReceiver.dispatch(ctx, VoiceReceiver.TYPE_PLAYER, null, null, action);
  }

  /** 返回 {song, artist}，做去前缀与空值清理。 */
  private static String[] parseSearchParam(String param) {
    String song = null;
    String artist = null;
    if (param != null && !param.trim().isEmpty()) {
      try {
        JSONObject json = new JSONObject(param);
        song = firstNonEmpty(json, "song", "name", "keyword", "query", "musicName", "title", "songName", "text", "content");
        artist = firstNonEmpty(json, "artist", "singer", "artistName", "singerName", "authors");
        if (song == null) {
          String keyword = firstNonEmpty(json, "keywords", "keyWord", "searchKey", "searchText");
          if (keyword != null) song = keyword;
        }
      } catch (Exception e) {
        song = param.trim();
      }
    }
    if (song != null) {
      song = VoiceReceiver.stripPlayPrefix(song.trim());
      if (song.isEmpty()) song = null;
    }
    if (artist != null) {
      artist = artist.trim();
      if (artist.isEmpty()) artist = null;
    }
    return new String[]{song, artist};
  }

  private static String firstNonEmpty(JSONObject json, String... keys) {
    for (String key : keys) {
      try {
        if (json.has(key) && !json.isNull(key)) {
          String value = json.getString(key).trim();
          if (!value.isEmpty()) return value;
        }
      } catch (Exception ignored) {
      }
    }
    return null;
  }

  private static void notifyObject(String action, String key, Object value) {
    try {
      JSONObject msg = new JSONObject();
      msg.put(key, value);
      notifyResult(action, CODE_SUCCESS, msg);
    } catch (Exception ignored) {
      notifyResult(action, CODE_SUCCESS, null);
    }
  }

  private static void notifyArray(String action, int value) {
    try {
      JSONArray msg = new JSONArray();
      msg.put(value);
      notifyResult(action, CODE_SUCCESS, msg);
    } catch (Exception ignored) {
      notifyResult(action, CODE_SUCCESS, null);
    }
  }

  private static void notifyResult(String action, int code, Object msg) {
    if (action == null) return;
    String json;
    try {
      JSONObject obj = new JSONObject();
      obj.put("action", action);
      obj.put("code", code);
      if (msg != null) obj.put("msg", msg);
      json = obj.toString();
    } catch (Exception e) {
      json = "{\"action\":\"" + action + "\",\"code\":" + code + "}";
    }
    Log.d(TAG, "result " + json);

    // 1) 通过车机 AIDL 传入的 callback 回传
    IBinder cb = sCallback;
    if (cb != null && cb.isBinderAlive()) {
      Parcel data = Parcel.obtain();
      Parcel reply = Parcel.obtain();
      try {
        data.writeInterfaceToken(DESCRIPTOR_CALLBACK);
        data.writeString(sAppContext == null ? "" : sAppContext.getPackageName());
        data.writeString(json);
        cb.transact(TX_CALLBACK_RESULT, data, reply, 0);
      } catch (Exception e) {
        Log.w(TAG, "callback transact failed: " + e.getMessage());
      } finally {
        reply.recycle();
        data.recycle();
      }
    }

    // 2) 兼容只监听广播的固件
    if (sAppContext != null) {
      try {
        Intent intent = new Intent(ACTION_COMMON_RESULT);
        intent.setPackage(PKG_AUTOVOICE);
        intent.putExtra("mediaApp", sAppContext.getPackageName());
        intent.putExtra("result", json);
        sAppContext.sendBroadcast(intent);
      } catch (Exception e) {
        Log.w(TAG, "result broadcast failed", e);
      }
    }
  }
}
