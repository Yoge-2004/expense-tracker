package com.example.expensetracker.infrastructure.security.ip;

import java.net.Inet4Address;
import java.net.InetAddress;

/**
 * Pure IP literal parsing and RFC 5952 canonicalization helpers for {@link ClientIpSelector}.
 *
 * <p>Uses Java 22+ {@link InetAddress#ofLiteral(String)} with strict dotted-quad IPv4 validation so
 * leading-zero octets are rejected and DNS lookups are never triggered.</p>
 */
final class IpAddressFormatSupport {

    private static final int MAX_IP_LITERAL_LENGTH = 45;

    private IpAddressFormatSupport() {
    }

    /**
     * Parses a strict IPv4 or IPv6 literal without triggering DNS resolution.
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
