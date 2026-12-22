package com.example.expensetracker.infrastructure.security;

import java.net.Inet4Address;
import java.net.InetAddress;

/**
 * Picks the real client address out of an {@code X-Forwarded-For} chain.
 *
 * <p>Every proxy <em>appends</em> the address it saw, so the left side of the chain is whatever the
 * client chose to send and can be forged freely, while the right side was written by our own
 * infrastructure. The selector therefore scans the chain from the right without allocating an
 * intermediate array or list and returns the first address that is not an internal one (loopback,
 * private, link-local, carrier-grade NAT, site-local, discard-only, or multicast), stopping if a
 * malformed or {@code unknown} hop is encountered so attacker-prepended entries to its left cannot
 * leak through. When the number of trusted proxies is known it can be pinned with {@code hops}
 * instead. Pure Java 22+ {@link InetAddress#ofLiteral(String)}: zero DNS lookups, and returned
 * addresses are canonicalized per RFC 5952 (with IPv4-mapped IPv6 unwrapped to IPv4) to prevent
 * rate-limit bucket evasion.</p>
 *
 * @author Yogeshwaran
 */
public final class ClientIpSelector {

    private static final int MAX_IP_LITERAL_LENGTH = 45;
    private static final int MAX_INSPECTED_HOPS = 64;

    private ClientIpSelector() {
    }

    /**
     * Selects and canonicalizes the client IP address from an {@code X-Forwarded-For} header value.
     *
     * @param forwardedFor the raw header value, may be {@code null}
     * @param hops         number of trusted proxies that append to the chain; {@code 0} means
     *                     "skip internal addresses from the right"; must be {@code >= 0}
     * @return the canonical client IP literal, or {@code null} when the chain holds nothing usable
     * @throws IllegalArgumentException if {@code hops < 0}
     */
    public static String fromForwardedFor(String forwardedFor, int hops) {
        if (hops < 0) {
            throw new IllegalArgumentException("hops must be >= 0, got: " + hops);
        }
        if (forwardedFor == null || forwardedFor.isBlank()) {
            return null;
        }

        int end = forwardedFor.length();
        int seen = 0;

        while (end >= 0) {
            int comma = end > 0 ? forwardedFor.lastIndexOf(',', end - 1) : -1;
            String candidate = forwardedFor.substring(comma + 1, end).trim();
            seen++;

            if (hops > 0) {
                if (seen == hops) {
                    InetAddress parsed = parseLiteral(candidate);
                    return parsed != null ? canonicalize(parsed) : null;
                }
            } else {
                InetAddress parsed = parseLiteral(candidate);
                if (parsed == null) {
                    // Stop at the first non-IP/empty/unknown hop so forged left-side entries cannot leak through.
                    return null;
                }
                if (!isInternal(parsed)) {
                    return canonicalize(parsed);
                }
                if (seen >= MAX_INSPECTED_HOPS) {
                    return null;
                }
            }

            if (comma < 0) {
                break;
            }
            end = comma;
        }
        return null;
    }

    /**
     * Returns {@code true} for text that is a strict plain IPv4 or IPv6 literal (no host names,
     * ports, brackets, zone IDs, or leading-zero IPv4 octets). Never triggers DNS lookups.
     *
     * @param value candidate IP string
     * @return {@code true} if {@code value} is a valid IPv4 or IPv6 literal
     */
    public static boolean isIpLiteral(String value) {
        return parseLiteral(value) != null;
    }

    /**
     * Returns {@code true} for addresses that belong to an internal, reserved, or non-global
     * network rather than to a public end user. Unparseable or blank values fail closed ({@code true}).
     *
     * @param ip IP literal string
     * @return {@code true} if internal, reserved, or invalid
     */
    public static boolean isInternal(String ip) {
        InetAddress parsed = parseLiteral(ip);
        return parsed == null || isInternal(parsed);
    }

    /**
     * Returns {@code true} for parsed addresses that belong to an internal, reserved, or non-global
     * network rather than to a public end user.
     *
     * @param address parsed IP address
     * @return {@code true} if internal, reserved, or {@code null}
     */
    public static boolean isInternal(InetAddress address) {
        if (address == null) {
            return true;
        }
        byte[] b = address.getAddress();
        if (b.length == 4) {
            int o0 = b[0] & 0xFF;
            int o1 = b[1] & 0xFF;
            return o0 == 0
                    || o0 == 10
                    || o0 == 127
                    || (o0 == 169 && o1 == 254)
                    || (o0 == 172 && o1 >= 16 && o1 <= 31)
                    || (o0 == 192 && o1 == 168)
                    || (o0 == 100 && o1 >= 64 && o1 <= 127)
                    || o0 >= 224;
        }
        int b0 = b[0] & 0xFF;
        int b1 = b[1] & 0xFF;
        boolean unspecifiedOrLoopback = true;
        for (int i = 0; i < 15; i++) {
            if (b[i] != 0) {
                unspecifiedOrLoopback = false;
                break;
            }
        }
        if (unspecifiedOrLoopback && (b[15] == 0 || b[15] == 1)) {
            return true;
        }
        // Unique Local (fc00::/7), Link-Local (fe80::/10), deprecated Site-Local (fec0::/10), Multicast (ff00::/8)
        if ((b0 & 0xFE) == 0xFC
                || (b0 == 0xFE && (b1 & 0xC0) == 0x80)
                || (b0 == 0xFE && (b1 & 0xC0) == 0xC0)
                || b0 == 0xFF) {
            return true;
        }
        // RFC 6666 Discard-Only prefix (100::/64)
        return b0 == 0x01 && b1 == 0x00
                && b[2] == 0 && b[3] == 0 && b[4] == 0 && b[5] == 0 && b[6] == 0 && b[7] == 0;
    }

    /**
     * Parses a strict IPv4 or IPv6 literal using Java 22+ {@link InetAddress#ofLiteral(String)}.
     * Rejects leading-zero IPv4 octets to avoid decimal-vs-octal parser differentials and never
     * triggers DNS resolution.
     */
    static InetAddress parseLiteral(String value) {
        if (value == null || value.isEmpty() || value.length() > MAX_IP_LITERAL_LENGTH) {
            return null;
        }
        if (value.indexOf(':') < 0 && !isStrictDottedQuadIpv4(value)) {
            return null;
        }
        try {
            return InetAddress.ofLiteral(value);
        } catch (IllegalArgumentException _) {
            return null;
        }
    }

    /**
     * Formats an {@link InetAddress} into canonical text per RFC 5952 (lowercase IPv6 with the
     * longest run of two or more zero hextets compressed to {@code ::}; IPv4 and IPv4-mapped IPv6
     * formatted as dotted-quad IPv4).
     */
    static String canonicalize(InetAddress address) {
        if (address instanceof Inet4Address) {
            return address.getHostAddress();
        }
        byte[] bytes = address.getAddress();
        int[] hextets = new int[8];
        for (int i = 0; i < 8; i++) {
            hextets[i] = ((bytes[i * 2] & 0xFF) << 8) | (bytes[i * 2 + 1] & 0xFF);
        }

        int bestStart = -1;
        int bestLen = 0;
        int curStart = -1;
        int curLen = 0;
        for (int i = 0; i < 8; i++) {
            if (hextets[i] == 0) {
                if (curStart < 0) {
                    curStart = i;
                    curLen = 1;
                } else {
                    curLen++;
                }
                if (curLen > bestLen) {
                    bestStart = curStart;
                    bestLen = curLen;
                }
            } else {
                curStart = -1;
                curLen = 0;
            }
        }
        if (bestLen < 2) {
            bestStart = -1;
            bestLen = 0;
        }

        StringBuilder sb = new StringBuilder(39);
        for (int i = 0; i < 8; i++) {
            if (i == bestStart) {
                sb.append("::");
                i += bestLen - 1;
                continue;
            }
            if (i > 0 && i != bestStart + bestLen) {
                sb.append(':');
            }
            sb.append(Integer.toHexString(hextets[i]));
        }
        return sb.toString();
    }

    private static boolean isStrictDottedQuadIpv4(String value) {
        int start = 0;
        int len = value.length();
        int octets = 0;
        while (start <= len) {
            int dot = value.indexOf('.', start);
            int end = dot < 0 ? len : dot;
            int octetLen = end - start;
            if (octetLen == 0 || octetLen > 3) {
                return false;
            }
            if (octetLen > 1 && value.charAt(start) == '0') {
                return false;
            }
            for (int i = start; i < end; i++) {
                char c = value.charAt(i);
                if (c < '0' || c > '9') {
                    return false;
                }
            }
            octets++;
            if (dot < 0) {
                break;
            }
            start = dot + 1;
        }
        return octets == 4;
    }
}
