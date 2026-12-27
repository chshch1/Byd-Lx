package cn.toside.music.mobile.voice.byd;

import android.os.Binder;
import android.os.IBinder;
import android.os.IInterface;
import android.os.Parcel;
import android.os.RemoteException;

/**
 * 小迪下发的媒体指令监听（我方实现、对方调用），等价于
 * com.bydsdk.autovoice.IBydMediaListener。
 * 三个回调方法参数均为 (指令名 method, json 参数串)。
 */
public interface IBydMediaListener extends IInterface {
  String DESCRIPTOR = "com.bydsdk.autovoice.IBydMediaListener";

  /** 查询类指令（getPlayStatus / getPlayContent / getSupport* 等）。 */
  void a(String method, String params) throws RemoteException;

  /** 搜索类指令（searchMusic，参数含 song / artist）。 */
  void e(String method, String params) throws RemoteException;

  /** 控制类指令（play / pause / next / setPlayPattern / jumpToPlay 等）。 */
  void m(String method, String params) throws RemoteException;

  /** 对方下发结果回传通道，后续用它把执行结果送回去。 */
  void g(IBydMediaCallback callback) throws RemoteException;

  abstract class Stub extends Binder implements IBydMediaListener {
    public Stub() {
      attachInterface(this, DESCRIPTOR);
    }

    public static IBydMediaListener asInterface(IBinder obj) {
      if (obj == null) return null;
      IInterface iin = obj.queryLocalInterface(DESCRIPTOR);
      if (iin instanceof IBydMediaListener) return (IBydMediaListener) iin;
      return null;
    }

    @Override
    public IBinder asBinder() {
      return this;
    }

    @Override
    public boolean onTransact(int code, Parcel data, Parcel reply, int flags) throws RemoteException {
      if (code == INTERFACE_TRANSACTION) {
        if (reply != null) reply.writeString(DESCRIPTOR);
        return true;
      }
      if (code == 4) {
        data.enforceInterface(DESCRIPTOR);
        g(IBydMediaCallback.Stub.asInterface(data.readStrongBinder()));
        return true;
      }
      data.enforceInterface(DESCRIPTOR);
      String method = data.readString();
      String params = data.readString();
      switch (code) {
        case 1:
          a(method, params);
          return true;
        case 2:
          e(method, params);
          return true;
        case 3:
          m(method, params);
          return true;
        default:
          return super.onTransact(code, data, reply, flags);
      }
    }
  }
}
