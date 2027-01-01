package expo.modules.pointercursor

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint

/** Renders vector preset cursor bitmaps for `PointerCursorModule`. */
internal object PointerCursorRenderer {
  fun parseColorSafe(hex: String, fallback: Int): Int =
    try { Color.parseColor(hex) } catch (_: Throwable) { fallback }

  fun renderPresetBitmap(styleId: String, px: Int, primaryColor: Int, surfaceColor: Int): Bitmap {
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
}
