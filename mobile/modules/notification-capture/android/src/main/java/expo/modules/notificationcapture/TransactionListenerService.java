package expo.modules.notificationcapture;

import android.app.Notification;
import android.content.ComponentName;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.ArrayList;
import java.util.List;

/**
 * Listens for notifications once the user has granted Notification access, and
 * queues only the ones
 * that pass {@link CaptureFilter}. While the app is closed this only queues;
 * the app records the
 * transactions the next time it is opened.
 */
public class TransactionListenerService extends NotificationListenerService {

  @Override
  public void onNotificationPosted(StatusBarNotification sbn) {
    try {
      if (sbn == null || CaptureStore.isPaused(this))
        return;
      Notification notification = sbn.getNotification();
      if (notification == null)
        return;

      boolean ongoing = (notification.flags & Notification.FLAG_ONGOING_EVENT) != 0;
      boolean groupSummary = (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0;

      String text = joinText(notification.extras);
      String pkg = sbn.getPackageName();
      if (!CaptureFilter.shouldKeep(pkg, getPackageName(), ongoing, groupSummary, text))
        return;

      String cleaned = CaptureFilter.clean(text);
      CaptureStore.add(this, CaptureFilter.dedupeKey(pkg, cleaned), cleaned, pkg, sbn.getPostTime());
      BackgroundTransactionSync.INSTANCE.syncAsync(this, null);
    } catch (Throwable ignored) {
      // A listener must never crash the system's notification flow.
    }
  }

  @Override
  public void onListenerConnected() {
    super.onListenerConnected();
    try {
      BackgroundTransactionSync.INSTANCE.syncAsync(this, null);
    } catch (Throwable ignored) {
      // Best-effort catch-up on reconnect or after reboot.
    }
  }

  @Override
  public void onListenerDisconnected() {
    super.onListenerDisconnected();
    // The system can unbind a listener (low memory, app update); ask to be bound
    // again.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      try {
        NotificationListenerService.requestRebind(new ComponentName(this, TransactionListenerService.class));
      } catch (Throwable ignored) {
        // Rebind is best effort.
      }
    }
  }

  private static String joinText(Bundle extras) {
    if (extras == null)
      return "";

    CharSequence[] rawLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
    List<String> textLines = new ArrayList<>();
    if (rawLines != null) {
      for (CharSequence line : rawLines) {
        if (line != null) textLines.add(line.toString());
      }
    }

    List<String> messagingTexts = new ArrayList<>();
    Object messagesObj = extras.get("android.messages");
    if (messagesObj instanceof Object[]) {
      for (Object msg : (Object[]) messagesObj) {
        if (msg instanceof Bundle) {
          CharSequence body = ((Bundle) msg).getCharSequence("text");
          if (body != null) messagingTexts.add(body.toString());
        }
      }
    } else if (messagesObj instanceof List<?>) {
      for (Object msg : (List<?>) messagesObj) {
        if (msg instanceof Bundle) {
          CharSequence body = ((Bundle) msg).getCharSequence("text");
          if (body != null) messagingTexts.add(body.toString());
        }
      }
    }

    return CaptureFilter.assembleNotificationText(
        charSeq(extras, Notification.EXTRA_TITLE),
        charSeq(extras, Notification.EXTRA_TITLE_BIG),
        charSeq(extras, Notification.EXTRA_TEXT),
        charSeq(extras, Notification.EXTRA_BIG_TEXT),
        charSeq(extras, Notification.EXTRA_SUB_TEXT),
        charSeq(extras, Notification.EXTRA_INFO_TEXT),
        charSeq(extras, Notification.EXTRA_SUMMARY_TEXT),
        textLines,
        messagingTexts);
  }

  private static String charSeq(Bundle extras, String key) {
    CharSequence value = extras.getCharSequence(key);
    return value != null ? value.toString() : null;
  }
}
