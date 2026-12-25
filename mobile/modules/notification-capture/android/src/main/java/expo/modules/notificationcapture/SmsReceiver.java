package expo.modules.notificationcapture;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Catches incoming bank / UPI transaction SMS messages directly, queues them safely,
 * and records them immediately in the background even when the app is completely closed.
 */
public class SmsReceiver extends BroadcastReceiver {

  @Override
  public void onReceive(Context context, Intent intent) {
    try {
      if (context == null || intent == null || CaptureStore.isPaused(context)) return;
      if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;

      SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
      if (messages == null || messages.length == 0) return;

      StringBuilder fullBody = new StringBuilder();
      String sender = null;
      long timestamp = System.currentTimeMillis();

      for (SmsMessage msg : messages) {
        if (msg == null) continue;
        if (sender == null) {
          sender = msg.getDisplayOriginatingAddress();
          if (sender == null) sender = msg.getOriginatingAddress();
        }
        String body = msg.getDisplayMessageBody();
        if (body == null) body = msg.getMessageBody();
        if (body != null) fullBody.append(body);
        long ts = msg.getTimestampMillis();
        if (ts > 0) timestamp = ts;
      }

      String text = fullBody.toString();
      if (sender == null) sender = "SMS";

      if (!CaptureFilter.shouldKeep(sender, context.getPackageName(), false, false, text)) return;

      String cleaned = CaptureFilter.clean(text);
      CaptureStore.add(context, CaptureFilter.dedupeKey(sender, cleaned), cleaned, sender, timestamp);

      final PendingResult pendingResult = goAsync();
      final AtomicBoolean finished = new AtomicBoolean(false);
      final Runnable finishOnce = () -> {
        if (finished.compareAndSet(false, true)) {
          try {
            pendingResult.finish();
          } catch (Throwable ignored) {
            // Already finished by OS.
          }
        }
      };
      // Safety ceiling below Android's 10s BroadcastReceiver limit to prevent ANRs.
      // If the worker is still draining when this ceiling fires, hand off to JobScheduler.
      final Context appCtx = context.getApplicationContext();
      final Handler handler = new Handler(Looper.getMainLooper());
      final Runnable timeoutFallback = () -> {
        if (finished.compareAndSet(false, true)) {
          try {
            if (CaptureStore.size(appCtx) > 0) {
              TransactionSyncJobService.Companion.scheduleRetry(appCtx, 15_000L);
            }
          } catch (Throwable ignored) {
            // Best-effort durable handoff.
          }
          try {
            pendingResult.finish();
          } catch (Throwable ignored) {
            // Already finished by OS.
          }
        }
      };
      handler.postDelayed(timeoutFallback, 8000L);
      BackgroundTransactionSync.INSTANCE.syncAsync(appCtx, () -> {
        handler.removeCallbacks(timeoutFallback);
        finishOnce.run();
        return kotlin.Unit.INSTANCE;
      });
    } catch (Throwable ignored) {
      // BroadcastReceiver must never crash the system SMS flow.
    }
  }
}
