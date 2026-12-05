package expo.modules.notificationcapture;

import android.app.Notification;
import android.content.ComponentName;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Listens for notifications once the user has granted Notification access, and queues only the ones
 * that pass {@link CaptureFilter}. While the app is closed this only queues; the app records the
 * transactions the next time it is opened.
 */
public class TransactionListenerService extends NotificationListenerService {

  @Override
  public void onNotificationPosted(StatusBarNotification sbn) {
    try {
      if (sbn == null || CaptureStore.isPaused(this)) return;
      Notification notification = sbn.getNotification();
      if (notification == null) return;

      boolean ongoing = (notification.flags & Notification.FLAG_ONGOING_EVENT) != 0;
      boolean groupSummary = (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0;

      String text = joinText(notification.extras);
      String pkg = sbn.getPackageName();
      if (!CaptureFilter.shouldKeep(pkg, getPackageName(), ongoing, groupSummary, text)) return;

      String cleaned = CaptureFilter.clean(text);
      CaptureStore.add(this, CaptureFilter.dedupeKey(pkg, cleaned), cleaned, pkg, sbn.getPostTime());
    } catch (Throwable ignored) {
      // A listener must never crash the system's notification flow.
    }
  }

  @Override
  public void onListenerDisconnected() {
    super.onListenerDisconnected();
    // The system can unbind a listener (low memory, app update); ask to be bound again.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      try {
        NotificationListenerService.requestRebind(new ComponentName(this, TransactionListenerService.class));
      } catch (Throwable ignored) {
        // Rebind is best effort.
      }
    }
  }

  private static String joinText(Bundle extras) {
    if (extras == null) return "";
    StringBuilder sb = new StringBuilder();
    CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
    CharSequence titleBig = extras.getCharSequence(Notification.EXTRA_TITLE_BIG);
    CharSequence text = extras.getCharSequence(Notification.EXTRA_TEXT);
    CharSequence big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

    append(sb, titleBig != null && titleBig.length() > 0 ? titleBig : title);

    // Prefer the expanded bigText when it already includes the short summary text to avoid duplication.
    String textStr = text != null ? text.toString().trim() : "";
    String bigStr = big != null ? big.toString().trim() : "";
    if (!bigStr.isEmpty() && (textStr.isEmpty() || bigStr.contains(textStr))) {
      append(sb, bigStr);
    } else {
      append(sb, textStr);
      if (!bigStr.isEmpty() && !textStr.contains(bigStr)) {
        append(sb, bigStr);
      }
    }

    append(sb, extras.getCharSequence(Notification.EXTRA_SUB_TEXT));
    append(sb, extras.getCharSequence(Notification.EXTRA_INFO_TEXT));
    append(sb, extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT));

    // InboxStyle lines (only append lines not already covered by bigText/text)
    CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
    if (lines != null && bigStr.isEmpty()) {
      for (CharSequence line : lines) {
        append(sb, line);
      }
    }

    // MessagingStyle messages (Google Messages, Samsung Messages, SMS apps):
    // Take only the latest message so older OTPs/promos in the same thread do not poison parsing.
    CharSequence latestMessage = extractLatestMessagingText(extras.get("android.messages"));
    if (latestMessage != null && latestMessage.length() > 0) {
      String latestStr = latestMessage.toString().trim();
      if (!sb.toString().contains(latestStr)) {
        append(sb, latestStr);
      }
    }

    return sb.toString();
  }

  private static CharSequence extractLatestMessagingText(Object messagesObj) {
    CharSequence latest = null;
    if (messagesObj instanceof Object[]) {
      Object[] arr = (Object[]) messagesObj;
      for (int i = arr.length - 1; i >= 0; i--) {
        if (arr[i] instanceof Bundle) {
          CharSequence t = ((Bundle) arr[i]).getCharSequence("text");
          if (t != null && t.length() > 0) {
            latest = t;
            break;
          }
        }
      }
    } else if (messagesObj instanceof java.util.List<?>) {
      java.util.List<?> list = (java.util.List<?>) messagesObj;
      for (int i = list.size() - 1; i >= 0; i--) {
        Object msg = list.get(i);
        if (msg instanceof Bundle) {
          CharSequence t = ((Bundle) msg).getCharSequence("text");
          if (t != null && t.length() > 0) {
            latest = t;
            break;
          }
        }
      }
    }
    return latest;
  }

  private static void append(StringBuilder sb, CharSequence part) {
    if (part == null || part.length() == 0) return;
    if (sb.length() > 0) sb.append(' ');
    sb.append(part);
  }
}
