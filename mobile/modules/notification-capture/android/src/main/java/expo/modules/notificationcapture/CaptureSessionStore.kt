package expo.modules.notificationcapture

import android.content.Context
import android.content.SharedPreferences
import android.graphics.Color
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hardware-backed session mirror for background Android transaction recording.
 *
 * The JWT is encrypted with an Android Keystore AES-256-GCM key and stored in private
 * app SharedPreferences so SmsReceiver and TransactionListenerService can record transactions
 * even when the React Native runtime is closed. Never bypasses or reads Expo SecureStore internals.
 */
object CaptureSessionStore {
  private const val PREFS_NAME = "notification_capture_session"
  private const val KEY_BASE_URL = "base_url"
  private const val KEY_USER_ID = "user_id"
  private const val KEY_TOKEN_ENC = "token_enc"
  private const val KEY_TOKEN_IV = "token_iv"
  private const val KEY_INSTANT_ENABLED = "instant_enabled"
  private const val KEY_SOUND_ENABLED = "sound_enabled"
  private const val KEY_THEME_ACCENT_COLOR = "theme_accent_color"
  private const val DEFAULT_THEME_ACCENT = 0xFFD4AF37.toInt()
  private const val KEY_CATEGORIES_USER_ID = "categories_user_id"
  private const val KEY_CATEGORIES_JSON = "categories_json"
  private const val KEY_LAST_SYNC_AT = "last_sync_at_ms"
  private const val KEY_LAST_RECORDED_AT = "last_recorded_at_ms"
  private const val KEY_LAST_SYNC_ERROR = "last_sync_error"

  private const val ANDROID_KEYSTORE = "AndroidKeyStore"
  private const val KEY_ALIAS = "et_capture_session_aes_v1"
  private const val TRANSFORMATION = "AES/GCM/NoPadding"
  private const val GCM_TAG_BITS = 128

  data class Session(
    val baseUrl: String,
    val userId: String,
    val token: String
  )

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  private fun getOrCreateKey(): SecretKey {
    val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
    val existing = ks.getKey(KEY_ALIAS, null)
    if (existing is SecretKey) return existing

    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
    val spec = KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setRandomizedEncryptionRequired(true)
      .build()
    generator.init(spec)
    return generator.generateKey()
  }

  fun saveSession(context: Context, baseUrl: String, userId: String, token: String) {
    val cleanBase = baseUrl.trim().trimEnd('/')
    val cleanUid = userId.trim()
    val cleanTok = token.trim()
    if (cleanBase.isEmpty() || cleanUid.isEmpty() || cleanTok.isEmpty()) {
      clearSession(context)
      return
    }
    try {
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
      val iv = cipher.iv
      val ciphertext = cipher.doFinal(cleanTok.toByteArray(Charsets.UTF_8))

      val p = prefs(context)
      val prevUid = p.getString(KEY_USER_ID, null)
      val editor = p.edit()
        .putString(KEY_BASE_URL, cleanBase)
        .putString(KEY_USER_ID, cleanUid)
        .putString(KEY_TOKEN_ENC, Base64.encodeToString(ciphertext, Base64.NO_WRAP))
        .putString(KEY_TOKEN_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
        .remove(KEY_LAST_SYNC_ERROR)
      if (prevUid != null && prevUid != cleanUid) {
        editor.remove(KEY_CATEGORIES_USER_ID).remove(KEY_CATEGORIES_JSON)
      }
      editor.commit()
    } catch (_: Exception) {
      // Never crash auth flows if the device keystore is temporarily unavailable.
    }
  }

  fun updateBaseUrl(context: Context, baseUrl: String) {
    val cleanBase = baseUrl.trim().trimEnd('/')
    if (cleanBase.isEmpty()) return
    val p = prefs(context)
    if (p.contains(KEY_USER_ID)) {
      p.edit().putString(KEY_BASE_URL, cleanBase).apply()
    }
  }

  fun clearSession(context: Context) {
    prefs(context).edit()
      .remove(KEY_BASE_URL)
      .remove(KEY_USER_ID)
      .remove(KEY_TOKEN_ENC)
      .remove(KEY_TOKEN_IV)
      .remove(KEY_CATEGORIES_USER_ID)
      .remove(KEY_CATEGORIES_JSON)
      .remove(KEY_LAST_SYNC_ERROR)
      .commit()
  }

  fun saveCategoriesJson(context: Context, userId: String, json: String) {
    val cleanUid = userId.trim()
    val cleanJson = json.trim()
    if (cleanUid.isEmpty() || cleanJson.isEmpty()) return
    prefs(context).edit()
      .putString(KEY_CATEGORIES_USER_ID, cleanUid)
      .putString(KEY_CATEGORIES_JSON, cleanJson)
      .apply()
  }

  fun loadCategoriesJson(context: Context, userId: String): String? {
    val p = prefs(context)
    val storedUid = p.getString(KEY_CATEGORIES_USER_ID, null)?.trim()
    if (storedUid != userId.trim()) return null
    return p.getString(KEY_CATEGORIES_JSON, null)?.takeIf { it.isNotBlank() }
  }

  fun recordSyncResult(context: Context, recordedCount: Int, errorCode: String?) {
    val now = System.currentTimeMillis()
    val editor = prefs(context).edit().putLong(KEY_LAST_SYNC_AT, now)
    if (recordedCount > 0) {
      editor.putLong(KEY_LAST_RECORDED_AT, now)
    }
    if (errorCode.isNullOrBlank()) {
      editor.remove(KEY_LAST_SYNC_ERROR)
    } else {
      editor.putString(KEY_LAST_SYNC_ERROR, errorCode)
    }
    editor.apply()
  }

  fun getLastSyncAtMs(context: Context): Long = prefs(context).getLong(KEY_LAST_SYNC_AT, 0L)

  fun getLastRecordedAtMs(context: Context): Long = prefs(context).getLong(KEY_LAST_RECORDED_AT, 0L)

  fun getLastSyncError(context: Context): String? = prefs(context).getString(KEY_LAST_SYNC_ERROR, null)

  fun hasStoredSession(context: Context): Boolean {
    val p = prefs(context)
    return !p.getString(KEY_BASE_URL, null).isNullOrBlank() &&
      !p.getString(KEY_USER_ID, null).isNullOrBlank() &&
      !p.getString(KEY_TOKEN_ENC, null).isNullOrBlank() &&
      !p.getString(KEY_TOKEN_IV, null).isNullOrBlank()
  }

  fun isStoredSessionExpired(context: Context): Boolean {
    val p = prefs(context)
    val encB64 = p.getString(KEY_TOKEN_ENC, null).orEmpty()
    val ivB64 = p.getString(KEY_TOKEN_IV, null).orEmpty()
    if (encB64.isEmpty() || ivB64.isEmpty()) return false
    return try {
      val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
      val key = ks.getKey(KEY_ALIAS, null) as? SecretKey ?: return false
      val iv = Base64.decode(ivB64, Base64.NO_WRAP)
      val ciphertext = Base64.decode(encB64, Base64.NO_WRAP)
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
      val token = String(cipher.doFinal(ciphertext), Charsets.UTF_8)
      token.isBlank() || isJwtExpired(token)
    } catch (_: Exception) {
      false
    }
  }

  fun setPreferences(context: Context, instantAlertsEnabled: Boolean, soundEnabled: Boolean) {
    prefs(context).edit()
      .putBoolean(KEY_INSTANT_ENABLED, instantAlertsEnabled)
      .putBoolean(KEY_SOUND_ENABLED, soundEnabled)
      .apply()
  }

  fun isInstantAlertsEnabled(context: Context): Boolean =
    prefs(context).getBoolean(KEY_INSTANT_ENABLED, true)

  fun isSoundEnabled(context: Context): Boolean =
    prefs(context).getBoolean(KEY_SOUND_ENABLED, true)

  fun saveThemeAccentColor(context: Context, hexColor: String) {
    val clean = hexColor.trim()
    if (clean.isEmpty()) return
    try {
      val parsed = Color.parseColor(clean)
      val opaque = (0xFF shl 24) or (parsed and 0x00FFFFFF)
      prefs(context).edit().putInt(KEY_THEME_ACCENT_COLOR, opaque).apply()
    } catch (_: IllegalArgumentException) {
      // Ignore invalid color strings.
    }
  }

  fun getThemeAccentColor(context: Context): Int =
    prefs(context).getInt(KEY_THEME_ACCENT_COLOR, DEFAULT_THEME_ACCENT)

  fun loadSession(context: Context): Session? {
    val p = prefs(context)
    val baseUrl = p.getString(KEY_BASE_URL, null)?.trim()?.trimEnd('/').orEmpty()
    val userId = p.getString(KEY_USER_ID, null)?.trim().orEmpty()
    val encB64 = p.getString(KEY_TOKEN_ENC, null).orEmpty()
    val ivB64 = p.getString(KEY_TOKEN_IV, null).orEmpty()
    if (baseUrl.isEmpty() || userId.isEmpty() || encB64.isEmpty() || ivB64.isEmpty()) {
      return null
    }
    return try {
      val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
      val key = ks.getKey(KEY_ALIAS, null) as? SecretKey ?: return null
      val iv = Base64.decode(ivB64, Base64.NO_WRAP)
      val ciphertext = Base64.decode(encB64, Base64.NO_WRAP)
      val cipher = Cipher.getInstance(TRANSFORMATION)
      cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
      val token = String(cipher.doFinal(ciphertext), Charsets.UTF_8)
      if (token.isBlank() || isJwtExpired(token)) {
        null
      } else {
        Session(baseUrl = baseUrl, userId = userId, token = token)
      }
    } catch (_: Exception) {
      // Key invalidated or corrupted blob; clear silently so next sign-in refreshes cleanly.
      clearSession(context)
      null
    }
  }

  fun isJwtExpired(token: String, skewMs: Long = 10_000L): Boolean {
    val parts = token.split(".")
    if (parts.size != 3) return false
    return try {
      val payloadBytes = Base64.decode(parts[1], Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
      val json = JSONObject(String(payloadBytes, Charsets.UTF_8))
      if (!json.has("exp")) return false
      val expSec = json.optDouble("exp", Double.NaN)
      if (expSec.isNaN()) return false
      System.currentTimeMillis() >= (expSec * 1000.0).toLong() - skewMs
    } catch (_: Exception) {
      false
    }
  }
}
