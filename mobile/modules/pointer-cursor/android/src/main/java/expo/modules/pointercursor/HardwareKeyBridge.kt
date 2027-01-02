package expo.modules.pointercursor

import android.app.Activity
import android.view.KeyEvent
import android.view.View
import android.view.Window
import android.widget.EditText
import android.widget.TextView

/**
 * Intercepts hardware keyboard key-down events on Android (ChromeOS, Android Desktop,
 * Bluetooth keyboards) by delegating `Activity.window.callback` without breaking
 * standard text editing or system navigation.
 */
internal object HardwareKeyBridge {
  private class KeyInterceptCallback(
    private val activity: Activity,
    private val delegate: Window.Callback,
    private val onKey: (Map<String, Any>) -> Unit
  ) : Window.Callback by delegate {

    override fun dispatchKeyEvent(event: KeyEvent?): Boolean {
      if (event != null && event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
        val mappedKey = mapKeyEvent(event)
        if (mappedKey != null) {
          val inInput = isEditableFocus(activity.currentFocus)
          val payload = mapOf<String, Any>(
            "key" to mappedKey,
            "altKey" to event.isAltPressed,
            "ctrlKey" to event.isCtrlPressed,
            "metaKey" to event.isMetaPressed,
            "shiftKey" to event.isShiftPressed,
            "inInput" to inInput
          )
          onKey(payload)
          if (shouldConsumeLocally(mappedKey, event, inInput)) {
            return true
          }
        }
      }
      return delegate.dispatchKeyEvent(event)
    }
  }

  /** Attaches the hardware-key callback to the given Activity window (idempotent). */
  fun attach(activity: Activity, onKey: (Map<String, Any>) -> Unit): Boolean {
    val window = activity.window ?: return false
    val current = window.callback ?: return false
    if (current is KeyInterceptCallback) return true
    window.callback = KeyInterceptCallback(activity, current, onKey)
    return true
  }

  private fun isEditableFocus(view: View?): Boolean {
    if (view == null) return false
    if (view is EditText) return true
    if (view.onCheckIsTextEditor()) return true
    if (view is TextView && view.editableText != null) return true
    return false
  }

  private fun shouldConsumeLocally(key: String, event: KeyEvent, inInput: Boolean): Boolean {
    if (event.isAltPressed && !event.isCtrlPressed && !event.isMetaPressed) return true
    if ((event.isCtrlPressed || event.isMetaPressed) && (key == "k" || key == "Enter")) return true
    if (!inInput && (key == "?" || key == "/")) return true
    return false
  }

  private fun mapKeyEvent(event: KeyEvent): String? {
    val unicode = event.unicodeChar
    if (unicode == '?'.code) return "?"
    val code = event.keyCode
    return when {
      code == KeyEvent.KEYCODE_ESCAPE -> "Escape"
      code == KeyEvent.KEYCODE_ENTER || code == KeyEvent.KEYCODE_NUMPAD_ENTER -> "Enter"
      code == KeyEvent.KEYCODE_DPAD_LEFT -> "ArrowLeft"
      code == KeyEvent.KEYCODE_DPAD_RIGHT -> "ArrowRight"
      code == KeyEvent.KEYCODE_SLASH -> if (event.isShiftPressed) "?" else "/"
      code in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 -> ('0' + (code - KeyEvent.KEYCODE_0)).toString()
      code in KeyEvent.KEYCODE_NUMPAD_0..KeyEvent.KEYCODE_NUMPAD_9 -> ('0' + (code - KeyEvent.KEYCODE_NUMPAD_0)).toString()
      code in KeyEvent.KEYCODE_A..KeyEvent.KEYCODE_Z -> ('a' + (code - KeyEvent.KEYCODE_A)).toString()
      unicode == '/'.code -> "/"
      else -> null
    }
  }
}
