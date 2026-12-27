package cn.toside.music.mobile.voice.byd;

import android.os.Binder;
import android.os.IBinder;
import android.os.IInterface;
import android.os.Parcel;
import android.os.RemoteException;

/**
 * 结果回传通道，等价于 com.bydsdk.autovoice.IBydMediaCallback。
 * 对方在注册后用 IBydMediaListener.g() 把它下发过来，我方执行完指令调用 q() 回结果。
 */
public interface IBydMediaCallback extends IInterface {
  String DESCRIPTOR = "com.bydsdk.autovoice.IBydMediaCallback";

  void q(String action, String json) throws RemoteException;

  abstract class Stub extends Binder implements IBydMediaCallback {
    public static IBydMediaCallback asInterface(IBinder obj) {
      if (obj == null) return null;
      IInterface iin = obj.queryLocalInterface(DESCRIPTOR);
      if (iin instanceof IBydMediaCallback) return (IBydMediaCallback) iin;
      return new Proxy(obj);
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
      if (code == 1) {
        data.enforceInterface(DESCRIPTOR);
        String action = data.readString();
        String json = data.readString();
        q(action, json);
        return true;
      }
      return super.onTransact(code, data, reply, flags);
    }
  }

  class Proxy implements IBydMediaCallback {
    private final IBinder remote;

    Proxy(IBinder remote) {
      this.remote = remote;
    }

    @Override
    public IBinder asBinder() {
      return remote;
    }

    @Override
    public void q(String action, String json) throws RemoteException {
      Parcel data = Parcel.obtain();
      Parcel reply = Parcel.obtain();
      try {
        data.writeInterfaceToken(DESCRIPTOR);
        data.writeString(action);
        data.writeString(json);
        remote.transact(1, data, reply, 0);
        reply.readException();
      } finally {
        reply.recycle();
        data.recycle();
      }
    }
  }
}
