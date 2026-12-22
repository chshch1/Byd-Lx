package cn.toside.music.mobile.car;

import android.os.Bundle;
import android.support.v4.media.MediaBrowserCompat;
import android.support.v4.media.MediaDescriptionCompat;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.media.MediaBrowserServiceCompat;

import java.util.ArrayList;
import java.util.List;

/**
 * 车机"媒体源"入口。
 *
 * 车机（含 BYD DiLink）在枚举媒体源/默认音乐应用时，会去找声明了
 * android.media.browse.MediaBrowserService 的服务。有了这个服务，
 * 车机媒体面板才能把 LX Music 当成一个可被控制的媒体源。
 *
 * 这里的会话只用于浏览，不设为 active，不会抢方向盘媒体键；
 * 真正的播放控制全部转发给 react-native-track-player 的会话。
 */
public class CarMediaBrowserService extends MediaBrowserServiceCompat {

  private static final String ROOT_ID = "lx_music_root";
  private static final String NOW_ID = "lx_music_now";

  private MediaSessionCompat session;

  @Override
  public void onCreate() {
    super.onCreate();

    session = new MediaSessionCompat(this, "LXMusicCar");
    session.setFlags(MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS
        | MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS);
    session.setCallback(new MediaSessionCompat.Callback() {
      @Override
      public void onPlay() {
        MediaKeyRouter.sendKey(CarMediaBrowserService.this, android.view.KeyEvent.KEYCODE_MEDIA_PLAY);
      }

      @Override
      public void onPause() {
        MediaKeyRouter.sendKey(CarMediaBrowserService.this, android.view.KeyEvent.KEYCODE_MEDIA_PAUSE);
      }

      @Override
      public void onSkipToNext() {
        MediaKeyRouter.sendKey(CarMediaBrowserService.this, android.view.KeyEvent.KEYCODE_MEDIA_NEXT);
      }

      @Override
      public void onSkipToPrevious() {
        MediaKeyRouter.sendKey(CarMediaBrowserService.this, android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS);
      }

      @Override
      public void onStop() {
        MediaKeyRouter.sendKey(CarMediaBrowserService.this, android.view.KeyEvent.KEYCODE_MEDIA_STOP);
      }

      @Override
      public void onPlayFromMediaId(String mediaId, Bundle extras) {
        MediaKeyRouter.sendKey(CarMediaBrowserService.this, android.view.KeyEvent.KEYCODE_MEDIA_PLAY);
      }
    });

    setSessionToken(session.getSessionToken());
  }

  @Nullable
  @Override
  public BrowserRoot onGetRoot(@NonNull String clientPackageName, int clientUid,
      @Nullable Bundle rootHints) {
    // 车机媒体面板、语音助手等允许浏览
    return new BrowserRoot(ROOT_ID, null);
  }

  @Override
  public void onLoadChildren(@NonNull String parentId,
      @NonNull Result<List<MediaBrowserCompat.MediaItem>> result) {
    if (!ROOT_ID.equals(parentId)) {
      result.sendResult(new ArrayList<>());
      return;
    }

    List<MediaBrowserCompat.MediaItem> items = new ArrayList<>();
    MediaMetadataCompat metadata = MediaKeyRouter.getCurrentMetadata(this);
    String title = "LX Music";
    String subtitle = "点击继续播放";
    if (metadata != null) {
      String name = metadata.getString(MediaMetadataCompat.METADATA_KEY_TITLE);
      String artist = metadata.getString(MediaMetadataCompat.METADATA_KEY_ARTIST);
      if (name != null && name.length() > 0) title = name;
      if (artist != null && artist.length() > 0) subtitle = artist;
    }

    MediaDescriptionCompat description = new MediaDescriptionCompat.Builder()
        .setMediaId(NOW_ID)
        .setTitle(title)
        .setSubtitle(subtitle)
        .build();

    items.add(new MediaBrowserCompat.MediaItem(description,
        MediaBrowserCompat.MediaItem.FLAG_PLAYABLE
            | MediaBrowserCompat.MediaItem.FLAG_BROWSABLE));
    result.sendResult(items);
  }

  @Override
  public void onDestroy() {
    if (session != null) {
      session.setActive(false);
      session.release();
      session = null;
    }
    super.onDestroy();
  }
}
