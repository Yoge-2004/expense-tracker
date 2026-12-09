package expo.modules.notificationcapture;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Handles the notification "Cancel" action while an in-app APK update is downloading.
 */
public class ApkUpdateCancelReceiver extends BroadcastReceiver {
  public static final String ACTION_CANCEL_DOWNLOAD = "expo.modules.notificationcapture.CANCEL_APK_UPDATE";

  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent != null && ACTION_CANCEL_DOWNLOAD.equals(intent.getAction())) {
      ApkUpdaterHelper.INSTANCE.cancelActiveDownload(context.getApplicationContext());
    }
  }
}
