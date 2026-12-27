package cn.toside.music.mobile.voice.byd;

import android.os.Binder;
import android.os.IBinder;
import android.os.IInterface;
import android.os.Parcel;
import android.os.RemoteException;

/**
 * 比亚迪 DiLink 100（新版小迪）AUTOVOICE 媒体注册接口，手写等价于
 * com.bydsdk.autovoice.IBydMediaAIDL（无 aidl 源码，按汽水音乐车机版 APK 反编译还原）。
 */
public interface IBydMediaAIDL extends IInterface {
  String DESCRIPTOR = "com.bydsdk.autovoice.IBydMediaAIDL";

  /** 实际用于注册：包名 + 媒体类型数组 + 指令监听。 */
  void i(String pkg, int[] mediaTypes, IBydMediaListener listener) throws RemoteException;

  /** 注销。 */
  void j(String pkg) throws RemoteException;

  abstract class Stub extends Binder implements IBydMediaAIDL {
    public static IBydMediaAIDL asInterface(IBinder obj) {
      if (obj == null) return null;
      IInterface iin = obj.queryLocalInterface(DESCRIPTOR);
      if (iin instanceof IBydMediaAIDL) return (IBydMediaAIDL) iin;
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
      return super.onTransact(code, data, reply, flags);
    }
  }

  class Proxy implements IBydMediaAIDL {
    private final IBinder remote;

    Proxy(IBinder remote) {
      this.remote = remote;
    }

    @Override
    public IBinder asBinder() {
      return remote;
    }

    @Override
    public void i(String pkg, int[] mediaTypes, IBydMediaListener listener) throws RemoteException {
      Parcel data = Parcel.obtain();
      Parcel reply = Parcel.obtain();
      try {
        data.writeInterfaceToken(DESCRIPTOR);
        data.writeString(pkg);
        data.writeIntArray(mediaTypes);
        data.writeStrongBinder(listener == null ? null : listener.asBinder());
        remote.transact(1, data, reply, 0);
        reply.readException();
      } finally {
        reply.recycle();
        data.recycle();
      }
    }

    @Override
    public void j(String pkg) throws RemoteException {
      Parcel data = Parcel.obtain();
      Parcel reply = Parcel.obtain();
      try {
        data.writeInterfaceToken(DESCRIPTOR);
        data.writeString(pkg);
        remote.transact(4, data, reply, 0);
        reply.readException();
      } finally {
        reply.recycle();
        data.recycle();
      }
    }
  }
}
