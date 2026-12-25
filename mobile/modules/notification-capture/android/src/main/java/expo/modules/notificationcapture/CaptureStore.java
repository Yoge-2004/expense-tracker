package expo.modules.notificationcapture;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;

/**
 * Small on-device queue of captured transaction texts, kept in this app's private SharedPreferences.
 * Capped and de-duplicated. Shared between native background sync and the JS poller via per-key
 * in-flight claims and persistent seen entries so transactions are never lost or double-recorded.
 */
final class CaptureStore {
  interface CaptureListener {
    void onCaptured(int queueSize);
    void onSynced(int count);
  }

  private static final String PREFS = "notification_capture";
  private static final String KEY_QUEUE = "queue";
  private static final String KEY_SEEN = "seen";
  private static final String KEY_PAUSED = "paused";
  static final int MAX_ITEMS = 200;
  static final int SEEN_MAX = 300;
  static final long SEEN_TTL_MS = 3L * 24L * 60L * 60L * 1000L;
  static final long SAME_KEY_WINDOW_MS = 2L * 60L * 1000L;
  static final long CROSS_SOURCE_WINDOW_MS = 10L * 60L * 1000L;

  private static final Object LOCK = new Object();
  private static final HashSet<String> IN_FLIGHT_KEYS = new HashSet<>();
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

  static boolean hasActiveListener() {
    return listener != null;
  }

  static void notifySynced(int count) {
    CaptureListener l = listener;
    if (count > 0 && l != null) {
      try {
        l.onSynced(count);
      } catch (Throwable ignored) {
        // Best-effort refresh signal when JS is alive.
      }
    }
  }

  static boolean tryClaimKey(String key) {
    if (key == null || key.isEmpty()) return false;
    synchronized (LOCK) {
      return IN_FLIGHT_KEYS.add(key);
    }
  }

  static void releaseKey(String key) {
    if (key == null || key.isEmpty()) return;
    synchronized (LOCK) {
      IN_FLIGHT_KEYS.remove(key);
    }
  }

  private static JSONArray loadArray(Context context, String prefKey) {
    String raw = prefs(context).getString(prefKey, null);
    if (raw == null) return new JSONArray();
    try {
      return new JSONArray(raw);
    } catch (JSONException e) {
      return new JSONArray();
    }
  }

  private static JSONArray load(Context context) {
    return loadArray(context, KEY_QUEUE);
  }

  private static JSONArray pruneSeenLocked(JSONArray seen, long now) {
    JSONArray kept = new JSONArray();
    for (int i = 0; i < seen.length(); i++) {
      JSONObject s = seen.optJSONObject(i);
      if (s == null) continue;
      long at = s.optLong("at", 0L);
      if (now - at <= SEEN_TTL_MS) kept.put(s);
    }
    if (kept.length() <= SEEN_MAX) return kept;
    JSONArray trimmed = new JSONArray();
    for (int i = kept.length() - SEEN_MAX; i < kept.length(); i++) {
      trimmed.put(kept.opt(i));
    }
    return trimmed;
  }

  private static String baseDedupeKey(String key) {
    if (key == null) return "";
    int sep = key.lastIndexOf(':');
    if (sep > 0 && key.length() - sep - 1 >= 10) {
      boolean allDigits = true;
      for (int i = sep + 1; i < key.length(); i++) {
        char c = key.charAt(i);
        if (c < '0' || c > '9') {
          allDigits = false;
          break;
        }
      }
      if (allDigits) return key.substring(0, sep);
    }
    return key;
  }

  static boolean isSeenDuplicate(Context context, String key, String fp, String pkg, long at) {
    long now = System.currentTimeMillis();
    synchronized (LOCK) {
      JSONArray seen = pruneSeenLocked(loadArray(context, KEY_SEEN), now);
      String safePkg = pkg == null ? "" : pkg;
      String itemBaseKey = baseDedupeKey(key);
      for (int i = 0; i < seen.length(); i++) {
        JSONObject s = seen.optJSONObject(i);
        if (s == null) continue;
        String seenKey = s.optString("k", "");
        long seenAt = s.optLong("at", 0L);
        if (key != null && (key.equals(seenKey) || (!itemBaseKey.isEmpty() && itemBaseKey.equals(baseDedupeKey(seenKey))))) {
          if (seenAt <= 0L || at <= 0L || Math.abs(seenAt - at) <= SAME_KEY_WINDOW_MS) {
            return true;
          }
        }
        if (fp != null && !fp.isEmpty()
            && fp.equals(s.optString("fp", ""))
            && !safePkg.equals(s.optString("p", ""))
            && Math.abs(seenAt - at) <= CROSS_SOURCE_WINDOW_MS) {
          return true;
        }
      }
      return false;
    }
  }

  static void markSeen(Context context, String key, String fp, String pkg, long at) {
    long now = System.currentTimeMillis();
    synchronized (LOCK) {
      JSONArray seen = pruneSeenLocked(loadArray(context, KEY_SEEN), now);
      try {
        JSONObject entry = new JSONObject();
        entry.put("k", key == null ? "" : key);
        entry.put("fp", fp == null ? "" : fp);
        entry.put("p", pkg == null ? "" : pkg);
        entry.put("at", at > 0L ? at : now);
        seen.put(entry);
      } catch (JSONException ignored) {
        return;
      }
      JSONArray trimmed = pruneSeenLocked(seen, now);
      prefs(context).edit().putString(KEY_SEEN, trimmed.toString()).commit();
    }
  }

  /** Adds a text unless an identical one is already queued within SAME_KEY_WINDOW_MS; drops the oldest beyond the cap. */
  static void add(Context context, String key, String text, String packageName, long postedAt) {
    int newSize = -1;
    synchronized (LOCK) {
      JSONArray current = load(context);
      String baseKey = baseDedupeKey(key);
      boolean hasKeyCollision = false;
      for (int i = 0; i < current.length(); i++) {
        JSONObject item = current.optJSONObject(i);
        if (item == null) continue;
        String existingKey = item.optString("k", "");
        if (key.equals(existingKey) || (!baseKey.isEmpty() && baseKey.equals(baseDedupeKey(existingKey)))) {
          long existingAt = item.optLong("at", 0L);
          if (existingAt <= 0L || postedAt <= 0L || Math.abs(existingAt - postedAt) <= SAME_KEY_WINDOW_MS) {
            return;
          }
          hasKeyCollision = true;
        }
      }
      String storedKey = hasKeyCollision ? (baseKey + ":" + postedAt) : key;
      try {
        JSONObject item = new JSONObject();
        item.put("k", storedKey);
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
      prefs(context).edit().putString(KEY_QUEUE, trimmed.toString()).commit();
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

  /** Returns unclaimed queued items as a JSON array string without removing them (safe peek-then-ack). */
  static String peek(Context context) {
    synchronized (LOCK) {
      JSONArray current = load(context);
      if (IN_FLIGHT_KEYS.isEmpty()) return current.toString();
      JSONArray visible = new JSONArray();
      for (int i = 0; i < current.length(); i++) {
        JSONObject item = current.optJSONObject(i);
        if (item == null) continue;
        if (!IN_FLIGHT_KEYS.contains(item.optString("k", ""))) {
          visible.put(item);
        }
      }
      return visible.toString();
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
        prefs(context).edit().remove(KEY_QUEUE).commit();
      } else {
        prefs(context).edit().putString(KEY_QUEUE, kept.toString()).commit();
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
