package expo.modules.notificationcapture;

import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Privacy filter for captured notifications. Pure Java (no Android classes) so
 * it can be unit-tested
 * locally with JUnit. Only a notification that looks like a money transaction
 * is ever kept; everything
 * else is dropped before it is stored, and nothing is sent off the device.
 */
public final class CaptureFilter {

  /** Hard cap on the stored text, so a long message can never bloat the queue. */
  public static final int MAX_TEXT_LENGTH = 600;

  /** Chat, social and other apps whose notifications are never read. */
  private static final Set<String> IGNORED_PACKAGES = new HashSet<>(Arrays.asList(
      "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thoughtcrime.securesms",
      "com.instagram.android", "com.facebook.katana", "com.facebook.orca", "com.snapchat.android",
      "com.twitter.android", "com.discord", "com.linkedin.android", "com.reddit.frontpage",
      "com.google.android.gm", "com.microsoft.office.outlook"));

  /**
   * An amount: Rs / Rs. / INR / currencies ($, €, £, ₹) before a number, or a
   * number followed by Rs / INR / USD.
   */
  private static final Pattern AMOUNT = Pattern.compile(
      "(?:\\brs\\.?|\\binr|\\busd|\\beur|\\bgbp|[\u20B9$€£])\\s*[0-9]|[0-9]+\\s*(?:rs\\b|inr\\b|usd\\b|eur\\b|gbp\\b)",
      Pattern.CASE_INSENSITIVE);

  /**
   * Bare numeric amount right beside an explicit debit/credit verb (matches JS
   * debitParser BARE_NUMBER_REGEX).
   */
  private static final Pattern BARE_MOVEMENT_AMOUNT = Pattern.compile(
      "(?:\\b[0-9]{1,7}(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?\\s+(?:is\\s+|was\\s+|has\\s+been\\s+)?(?:debited|credited|spent|paid|sent|received|withdrawn|transferred|deducted)\\b"
          + "|\\b(?:debited|credited|spent|paid|sent|received|withdrawn|transferred|deducted)\\s+(?:with\\s+|by\\s+|for\\s+|of\\s+)?[0-9]{1,7}(?:,[0-9]{2,3})*(?:\\.[0-9]{1,2})?\\b)",
      Pattern.CASE_INSENSITIVE);

  /**
   * A transaction word used across UPI apps (GPay, PhonePe, Paytm, CRED), banks,
   * and SMS.
   */
  private static final Pattern TRANSACTION_WORD = Pattern.compile(
      "debit|credit|spent|paid|payment|pay|sent|received|transfer|transferred|autopay|\\bupi\\b|a/c|acct|account|\\bcard\\b|\\btxn\\b|transaction|bill|vpa|remittance",
      Pattern.CASE_INSENSITIVE);

  /**
   * Words that show the money actually moved, as opposed to a code or an offer.
   */
  private static final Pattern MONEY_MOVED = Pattern.compile(
      "debited|credited|spent|paid|withdrawn|received|sent|transferred|autopay|successful|completed",
      Pattern.CASE_INSENSITIVE);

  private static final Pattern OTP = Pattern.compile(
      "\\botp\\b|one[- ]time password|verification code", Pattern.CASE_INSENSITIVE);

  private CaptureFilter() {
  }

  /**
   * @param packageName  package that posted the notification
   * @param ownPackage   this app's package (its own notifications are ignored)
   * @param ongoing      true for a persistent notification (music, navigation,
   *                     downloads)
   * @param groupSummary true for the summary row of a grouped notification
   * @param text         title and body joined together
   */
  public static boolean shouldKeep(String packageName, String ownPackage, boolean ongoing,
      boolean groupSummary, String text) {
    if (text == null || text.trim().isEmpty())
      return false;
    if (ongoing || groupSummary)
      return false;
    if (packageName == null)
      return false;
    if (packageName.equals(ownPackage) || IGNORED_PACKAGES.contains(packageName))
      return false;
    boolean hasCurrencyAmount = AMOUNT.matcher(text).find();
    boolean hasBareMovedAmount = BARE_MOVEMENT_AMOUNT.matcher(text).find();
    if (!hasCurrencyAmount && !hasBareMovedAmount)
      return false;
    if (!TRANSACTION_WORD.matcher(text).find())
      return false;
    // A message that is only a one-time code must not be kept.
    if (OTP.matcher(text).find() && !MONEY_MOVED.matcher(text).find())
      return false;
    return true;
  }

  /**
   * Builds one clean notification string from Android extras without repeating {@code text} inside
   * {@code bigText} or concatenating stale messages from a {@code MessagingStyle} thread.
   */
  public static String assembleNotificationText(
      String title,
      String titleBig,
      String text,
      String bigText,
      String subText,
      String infoText,
      String summaryText,
      List<String> textLines,
      List<String> messagingTexts) {
    StringBuilder sb = new StringBuilder();

    String cleanTitle = trimToNull(title);
    String cleanTitleBig = trimToNull(titleBig);
    if (cleanTitle != null && cleanTitleBig != null && cleanTitleBig.contains(cleanTitle)) {
      appendDistinct(sb, cleanTitleBig);
    } else {
      appendDistinct(sb, cleanTitle);
      appendDistinct(sb, cleanTitleBig);
    }

    appendDistinct(sb, pickRicherBody(text, bigText));
    appendDistinct(sb, subText);
    appendDistinct(sb, infoText);
    appendDistinct(sb, summaryText);

    if (textLines != null) {
      for (String line : textLines) {
        appendDistinct(sb, line);
      }
    }

    if (messagingTexts != null) {
      for (int i = messagingTexts.size() - 1; i >= 0; i--) {
        String latest = trimToNull(messagingTexts.get(i));
        if (latest != null) {
          appendDistinct(sb, latest);
          break;
        }
      }
    }

    return sb.toString();
  }

  private static String pickRicherBody(String text, String bigText) {
    String cleanText = trimToNull(text);
    String cleanBig = trimToNull(bigText);
    if (cleanText == null) return cleanBig;
    if (cleanBig == null || cleanText.equals(cleanBig)) return cleanText;

    String prefix = stripTrailingEllipsis(cleanText);
    if (!prefix.isEmpty() && cleanBig.startsWith(prefix)) return cleanBig;
    if (cleanBig.contains(cleanText)) return cleanBig;
    if (cleanText.contains(cleanBig)) return cleanText;
    return cleanText + " " + cleanBig;
  }

  private static String stripTrailingEllipsis(String value) {
    if (value.endsWith("...")) return value.substring(0, value.length() - 3).trim();
    if (value.endsWith("\u2026")) return value.substring(0, value.length() - 1).trim();
    return value;
  }

  private static void appendDistinct(StringBuilder sb, String rawPart) {
    String part = trimToNull(rawPart);
    if (part == null) return;
    if (sb.indexOf(part) >= 0) return;
    if (sb.length() > 0) sb.append(' ');
    sb.append(part);
  }

  private static String trimToNull(String value) {
    if (value == null) return null;
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  /** Collapses whitespace and cuts the text to {@link #MAX_TEXT_LENGTH}. */
  public static String clean(String text) {
    if (text == null)
      return "";
    String single = text.replaceAll("\\s+", " ").trim();
    return single.length() > MAX_TEXT_LENGTH ? single.substring(0, MAX_TEXT_LENGTH) : single;
  }

  /** Stable key used to drop an identical notification that arrives twice. */
  public static String dedupeKey(String packageName, String cleanedText) {
    String basis = (packageName == null ? "" : packageName) + "|" + cleanedText.toLowerCase(Locale.ROOT);
    return Integer.toHexString(basis.hashCode()) + "-" + cleanedText.length();
  }
}
