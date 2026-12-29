package expo.modules.pointercursor

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.util.Base64
import android.view.PointerIcon
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.roundToInt

/**
 * Expo native module applying custom hardware mouse / Bluetooth pointer icons
 * via Android's `View.setPointerIcon` API (API 24+) on the root window decorView.
 */
class PointerCursorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PointerCursor")

    Function("setPresetCursor") { styleId: String, primaryHex: String, surfaceHex: String ->
      applyPresetCursor(styleId, primaryHex, surfaceHex)
    }

    Function("setCustomImageCursor") { dataUri: String, sizeDp: Int, hotspotX: Float, hotspotY: Float ->
      applyCustomImageCursor(dataUri, sizeDp, hotspotX, hotspotY)
    }

    Function("clearCursor") {
      applyPointerIcon(null)
    }
  }

  private fun applyPresetCursor(styleId: String, primaryHex: String, surfaceHex: String): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    if (styleId == "system") return applyPointerIcon(null)

    val activity = appContext.currentActivity ?: return false
    val density = activity.resources.displayMetrics.density.coerceIn(1f, 4f)
    val primaryColor = parseColorSafe(primaryHex, Color.parseColor("#D4AF37"))
    val surfaceColor = parseColorSafe(surfaceHex, Color.parseColor("#111116"))

    val sizeDp = when (styleId) {
      "minimal" -> 22
      "high-contrast" -> 34
      else -> 28
    }
    val px = (sizeDp * density).roundToInt().coerceIn(24, 128)
    val bitmap = renderPresetBitmap(styleId, px, primaryColor, surfaceColor)
    val center = px / 2f
    val icon = PointerIcon.create(bitmap, center, center)
    return applyPointerIcon(icon)
  }

  private fun applyCustomImageCursor(
    dataUri: String,
    sizeDp: Int,
    hotspotX: Float,
    hotspotY: Float
  ): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    val activity = appContext.currentActivity ?: return false
    val commaIdx = dataUri.indexOf(',')
    if (commaIdx <= 0 || !dataUri.startsWith("data:image/")) return false
    // Android BitmapFactory decodes raster formats (PNG, WebP, JPEG); SVG falls back to preset.
    if (dataUri.startsWith("data:image/svg+xml")) return false

    return try {
      val base64Payload = dataUri.substring(commaIdx + 1)
      val bytes = Base64.decode(base64Payload, Base64.DEFAULT)
      val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return false
      val density = activity.resources.displayMetrics.density.coerceIn(1f, 4f)
      val targetPx = (sizeDp.coerceIn(16, 48) * density).roundToInt().coerceIn(24, 128)
      val scaled = Bitmap.createScaledBitmap(decoded, targetPx, targetPx, true)
      if (scaled != decoded) decoded.recycle()

      val scaleFactor = targetPx.toFloat() / sizeDp.coerceIn(16, 48).toFloat()
      val hx = (hotspotX * scaleFactor).coerceIn(0f, (targetPx - 1).toFloat())
      val hy = (hotspotY * scaleFactor).coerceIn(0f, (targetPx - 1).toFloat())
      val icon = PointerIcon.create(scaled, hx, hy)
      applyPointerIcon(icon)
    } catch (_: Throwable) {
      false
    }
  }

  private fun applyPointerIcon(icon: PointerIcon?): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    val activity = appContext.currentActivity ?: return false
    activity.runOnUiThread {
      val root = activity.window?.decorView ?: return@runOnUiThread
      root.pointerIcon = icon
    }
    return true
  }

  private fun renderPresetBitmap(
    styleId: String,
    px: Int,
    primaryColor: Int,
    surfaceColor: Int
  ): Bitmap {
    val bitmap = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val cx = px / 2f
    val cy = px / 2f
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)

    when (styleId) {
      "minimal" -> {
        paint.style = Paint.Style.FILL
        paint.color = surfaceColor
        canvas.drawCircle(cx, cy, px * 0.30f, paint)
        paint.color = primaryColor
        canvas.drawCircle(cx, cy, px * 0.20f, paint)
      }
      "high-contrast" -> {
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = (px * 0.14f).coerceAtLeast(3f)
        paint.color = surfaceColor
        canvas.drawCircle(cx, cy, px * 0.38f, paint)

        paint.strokeWidth = (px * 0.08f).coerceAtLeast(2f)
        paint.color = primaryColor
        canvas.drawCircle(cx, cy, px * 0.38f, paint)

        paint.style = Paint.Style.FILL
        paint.color = primaryColor
        canvas.drawCircle(cx, cy, px * 0.12f, paint)
      }
      else -> {
        // "luxe" Lumina Ring preset: crisp translucent halo, accent ring, and precision center dot.
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = (px * 0.10f).coerceAtLeast(2f)
        paint.color = surfaceColor
        canvas.drawCircle(cx, cy, px * 0.38f, paint)

        paint.strokeWidth = (px * 0.065f).coerceAtLeast(1.5f)
        paint.color = primaryColor
        canvas.drawCircle(cx, cy, px * 0.38f, paint)

        paint.style = Paint.Style.FILL
        paint.color = primaryColor
        canvas.drawCircle(cx, cy, px * 0.11f, paint)
      }
    }
    return bitmap
  }

  private fun parseColorSafe(hex: String, fallback: Int): Int {
    return try {
      Color.parseColor(hex)
    } catch (_: Throwable) {
      fallback
    }
  }
}
