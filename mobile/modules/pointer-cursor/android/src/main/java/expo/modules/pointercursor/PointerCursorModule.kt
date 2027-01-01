package expo.modules.pointercursor

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.os.Build
import android.util.Base64
import android.view.MotionEvent
import android.view.PointerIcon
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.roundToInt

/** Transparent topmost pass-through overlay overriding child pointer icons across a window. */
private class PointerCursorOverlayView(context: Context) : View(context) {
  @Volatile var activeIcon: PointerIcon? = null

  init {
    isClickable = false
    isFocusable = false
    isFocusableInTouchMode = false
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    elevation = 100000f
    translationZ = 100000f
  }

  override fun onTouchEvent(event: MotionEvent?): Boolean = false
  override fun onGenericMotionEvent(event: MotionEvent?): Boolean = false
  override fun onHoverEvent(event: MotionEvent?): Boolean = false
  override fun onResolvePointerIcon(event: MotionEvent?, pointerIndex: Int): PointerIcon? = activeIcon
}

/**
 * Expo native module applying custom hardware mouse / Bluetooth pointer icons
 * via Android's `View.onResolvePointerIcon` API (API 24+) and forwarding hardware
 * keyboard shortcut events (`onHardwareKeyDown`) to JavaScript.
 */
class PointerCursorModule : Module() {
  @Volatile private var currentIcon: PointerIcon? = null
  private var watchedDecor: ViewGroup? = null
  private var focusListener: ViewTreeObserver.OnWindowFocusChangeListener? = null

  override fun definition() = ModuleDefinition {
    Name("PointerCursor")
    Events("onHardwareKeyDown")

    OnActivityEntersForeground {
      attachHardwareKeyBridge()
    }

    Function("setPresetCursor") { styleId: String, primaryHex: String, surfaceHex: String ->
      applyPresetCursor(styleId, primaryHex, surfaceHex)
    }

    Function("setCustomImageCursor") { dataUri: String, sizeDp: Int, hotspotX: Float, hotspotY: Float ->
      applyCustomImageCursor(dataUri, sizeDp, hotspotX, hotspotY)
    }

    Function("clearCursor") {
      applyPointerIcon(null)
    }

    Function("syncActiveWindows") {
      syncCurrentIconToWindows()
    }

    Function("attachHardwareKeys") {
      attachHardwareKeyBridge()
    }
  }

  private fun attachHardwareKeyBridge(): Boolean {
    val activity = appContext.currentActivity ?: return false
    activity.runOnUiThread {
      HardwareKeyBridge.attach(activity) { payload ->
        sendEvent("onHardwareKeyDown", payload)
      }
    }
    return true
  }

  private fun applyPresetCursor(styleId: String, primaryHex: String, surfaceHex: String): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    if (styleId == "system") return applyPointerIcon(null)

    val activity = appContext.currentActivity ?: return false
    val density = activity.resources.displayMetrics.density.coerceIn(1f, 4f)
    val primaryColor = PointerCursorRenderer.parseColorSafe(primaryHex, Color.parseColor("#D4AF37"))
    val surfaceColor = PointerCursorRenderer.parseColorSafe(surfaceHex, Color.parseColor("#111116"))
    val sizeDp = when (styleId) {
      "minimal" -> 22
      "high-contrast" -> 34
      else -> 28
    }
    val px = (sizeDp * density).roundToInt().coerceIn(24, 128)
    val bitmap = PointerCursorRenderer.renderPresetBitmap(styleId, px, primaryColor, surfaceColor)
    val center = px / 2f
    return applyPointerIcon(PointerIcon.create(bitmap, center, center))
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
    if (dataUri.startsWith("data:image/svg+xml")) return false

    return try {
      val bytes = Base64.decode(dataUri.substring(commaIdx + 1), Base64.DEFAULT)
      val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return false
      val density = activity.resources.displayMetrics.density.coerceIn(1f, 4f)
      val targetPx = (sizeDp.coerceIn(16, 48) * density).roundToInt().coerceIn(24, 128)
      val scaled = Bitmap.createScaledBitmap(decoded, targetPx, targetPx, true)
      if (scaled != decoded) decoded.recycle()

      val scaleFactor = targetPx.toFloat() / sizeDp.coerceIn(16, 48).toFloat()
      val hx = (hotspotX * scaleFactor).coerceIn(0f, (targetPx - 1).toFloat())
      val hy = (hotspotY * scaleFactor).coerceIn(0f, (targetPx - 1).toFloat())
      applyPointerIcon(PointerIcon.create(scaled, hx, hy))
    } catch (_: Throwable) {
      false
    }
  }

  private fun collectWindowRoots(activity: Activity): List<ViewGroup> {
    val roots = LinkedHashSet<ViewGroup>()
    (activity.window?.decorView as? ViewGroup)?.let { roots.add(it) }
    try {
      val wmgClass = Class.forName("android.view.WindowManagerGlobal")
      val wmg = wmgClass.getMethod("getInstance").invoke(null)
      val viewsField = wmgClass.getDeclaredField("mViews").apply { isAccessible = true }
      (viewsField.get(wmg) as? List<*>)?.forEach { v -> if (v is ViewGroup) roots.add(v) }
    } catch (_: Throwable) {
      // Fallback safely to primary Activity decorView if WindowManagerGlobal is restricted.
    }
    return roots.toList()
  }

  private fun applyOverlayToRoot(decor: ViewGroup, context: Context, icon: PointerIcon?) {
    decor.pointerIcon = icon
    var overlay = decor.findViewWithTag<PointerCursorOverlayView>(OVERLAY_TAG)
    if (icon == null) {
      if (overlay != null) {
        overlay.activeIcon = null
        overlay.visibility = View.GONE
      }
      return
    }
    if (overlay == null) {
      overlay = PointerCursorOverlayView(context).apply { tag = OVERLAY_TAG }
      decor.addView(
        overlay,
        ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
      )
    }
    overlay.activeIcon = icon
    overlay.pointerIcon = icon
    overlay.visibility = View.VISIBLE
    overlay.bringToFront()
  }

  private fun sweepWindows(activity: Activity, icon: PointerIcon?) {
    collectWindowRoots(activity).forEach { decor -> applyOverlayToRoot(decor, activity, icon) }
  }

  private fun ensureWindowFocusWatcher(activity: Activity) {
    val decor = activity.window?.decorView as? ViewGroup ?: return
    if (watchedDecor === decor) return
    focusListener?.let { prev ->
      try { watchedDecor?.viewTreeObserver?.removeOnWindowFocusChangeListener(prev) } catch (_: Throwable) {}
    }
    val listener = ViewTreeObserver.OnWindowFocusChangeListener { _ ->
      val icon = currentIcon ?: return@OnWindowFocusChangeListener
      sweepWindows(activity, icon)
      decor.postDelayed({ sweepWindows(activity, currentIcon) }, 32L)
      decor.postDelayed({ sweepWindows(activity, currentIcon) }, 140L)
    }
    decor.viewTreeObserver.addOnWindowFocusChangeListener(listener)
    watchedDecor = decor
    focusListener = listener
  }

  private fun syncCurrentIconToWindows(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    val activity = appContext.currentActivity ?: return false
    val icon = currentIcon
    activity.runOnUiThread {
      sweepWindows(activity, icon)
      if (icon != null) {
        activity.window?.decorView?.postDelayed({ sweepWindows(activity, currentIcon) }, 48L)
      }
    }
    return true
  }

  private fun applyPointerIcon(icon: PointerIcon?): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
    currentIcon = icon
    val activity = appContext.currentActivity ?: return false
    activity.runOnUiThread {
      ensureWindowFocusWatcher(activity)
      sweepWindows(activity, icon)
    }
    return true
  }

  companion object {
    private const val OVERLAY_TAG = "expense_tracker_pointer_cursor_overlay"
  }
}
