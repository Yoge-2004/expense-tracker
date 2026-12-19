package expo.modules.notificationcapture;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Small on-device queue of captured transaction texts, kept in this app's private SharedPreferences.
 * Capped and de-duplicated. The app drains it when it is opened; nothing leaves the device from here.
 */
final class CaptureStore {
  interface CaptureListener {
    void onCaptured(int queueSize);
  }

  private static final String PREFS = "notification_capture";
  private static final String KEY_QUEUE = "queue";
  private static final String KEY_PAUSED = "paused";
  static final int MAX_ITEMS = 200;

  private static final Object LOCK = new Object();
  private static volatile CaptureListener listener;

  private CaptureStore() {}

  static void setListener(CaptureListener l) {
    listener = l;
  }

  private static SharedPreferences prefs(Context context) {
    return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
  }

  static boolean isPaused(Context context) {
    return prefs(context).getBoolean(KEY_PAUSED, false);
  }

  static void setPaused(Context context, boolean paused) {
    prefs(context).edit().putBoolean(KEY_PAUSED, paused).apply();
  }

  private static JSONArray load(Context context) {
    String raw = prefs(context).getString(KEY_QUEUE, null);
    if (raw == null) return new JSONArray();
    try {
      return new JSONArray(raw);
    } catch (JSONException e) {
      return new JSONArray();
    }
  }

  /** Adds a text unless an identical one is already queued; drops the oldest beyond the cap. */
  static void add(Context context, String key, String text, String packageName, long postedAt) {
    int newSize = -1;
    synchronized (LOCK) {
      JSONArray current = load(context);
      for (int i = 0; i < current.length(); i++) {
        JSONObject item = current.optJSONObject(i);
        if (item != null && key.equals(item.optString("k"))) return;
      }
      try {
        JSONObject item = new JSONObject();
        item.put("k", key);
        item.put("t", text);
        item.put("p", packageName == null ? "" : packageName);
        item.put("at", postedAt);
        current.put(item);
      } catch (JSONException e) {
        return;
      }
      JSONArray trimmed = current;
      if (current.length() > MAX_ITEMS) {
        trimmed = new JSONArray();
        for (int i = current.length() - MAX_ITEMS; i < current.length(); i++) {
          trimmed.put(current.opt(i));
        }
      }
      prefs(context).edit().putString(KEY_QUEUE, trimmed.toString()).apply();
      newSize = trimmed.length();
    }
    CaptureListener l = listener;
    if (newSize > 0 && l != null) {
      try {
        l.onCaptured(newSize);
      } catch (Throwable ignored) {
        // Listener delivery must never crash background capture.
      }
    }
  }

  static int size(Context context) {
    synchronized (LOCK) {
      return load(context).length();
    }
  }

  /** Returns the queue as a JSON array string without removing items (safe peek-then-ack). */
  static String peek(Context context) {
    synchronized (LOCK) {
      return load(context).toString();
    }
  }

  /** Removes only the items whose dedupe keys were acknowledged as recorded, duplicate, or ignored. */
  static void removeKeys(Context context, String keysJson) {
    if (keysJson == null || keysJson.isEmpty()) return;
    final JSONArray keys;
    try {
      keys = new JSONArray(keysJson);
    } catch (JSONException e) {
      return;
    }
    if (keys.length() == 0) return;

    java.util.HashSet<String> toRemove = new java.util.HashSet<>(keys.length());
    for (int i = 0; i < keys.length(); i++) {
      String k = keys.optString(i, "");
      if (!k.isEmpty()) toRemove.add(k);
    }
    if (toRemove.isEmpty()) return;

    synchronized (LOCK) {
      JSONArray current = load(context);
      JSONArray kept = new JSONArray();
      for (int i = 0; i < current.length(); i++) {
        JSONObject item = current.optJSONObject(i);
        if (item == null) continue;
        String key = item.optString("k", "");
        if (!toRemove.contains(key)) {
          kept.put(item);
        }
      }
      if (kept.length() == 0) {
        prefs(context).edit().remove(KEY_QUEUE).apply();
      } else {
        prefs(context).edit().putString(KEY_QUEUE, kept.toString()).apply();
      }
    }
  }

  /** Returns the queue as a JSON array string and empties it. */
  static String drain(Context context) {
    synchronized (LOCK) {
      JSONArray current = load(context);
      prefs(context).edit().remove(KEY_QUEUE).apply();
      return current.toString();
    }
  }
}
