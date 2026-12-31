package com.example.expensetracker.infrastructure.security.ip;

import java.net.InetAddress;
import java.util.Arrays;
import java.util.Optional;

/**
 * Immutable, pre-parsed IPv4 or IPv6 CIDR block for zero-allocation hot-path matching.
 *
 * <p>Literals are parsed with {@link IpAddressFormatSupport#parseLiteral(String)}: strict dotted-quad
 * IPv4 (no shorthand such as {@code "10/8"} or {@code "10.1"}, no leading-zero octets) and IPv6 via
 * Java 22+ {@link InetAddress#ofLiteral(String)}, so parsing never triggers OS DNS lookups.</p>
 *
 * @param network   masked network address bytes (4 bytes for IPv4, 16 bytes for IPv6)
 * @param fullBytes number of leading full bytes that must match exactly
 * @param tailMask  bitmask applied to {@code network[fullBytes]} when prefix length is not byte-aligned
 * @author Yogeshwaran
 */
public record CidrBlock(byte[] network, int fullBytes, int tailMask) {

    public CidrBlock {
        network = network.clone();
    }

    @Override
    public byte[] network() {
        return network.clone();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof CidrBlock that
                && fullBytes == that.fullBytes
                && tailMask == that.tailMask
                && Arrays.equals(network, that.network);
    }

    @Override
    public int hashCode() {
        int result = Arrays.hashCode(network);
        result = 31 * result + fullBytes;
        return 31 * result + tailMask;
    }

    @Override
    public String toString() {
        return "CidrBlock[network=" + Arrays.toString(network)
                + ", fullBytes=" + fullBytes
                + ", tailMask=" + tailMask + "]";
    }

    /**
     * Parses a CIDR string (e.g. {@code "10.0.0.0/8"}, {@code "::1/128"}, or a single IP literal
     * like {@code "127.0.0.1"}) into a precomputed {@link CidrBlock}.
     *
     * @param cidr the raw CIDR expression
     * @return the parsed block, or {@link Optional#empty()} if malformed
     */
    public static Optional<CidrBlock> parse(String cidr) {
        if (cidr == null || cidr.isBlank()) {
            return Optional.empty();
        }
        String trimmed = cidr.trim();
        int slash = trimmed.indexOf('/');
        String addressPart = slash >= 0 ? trimmed.substring(0, slash).trim() : trimmed;
        if (addressPart.isEmpty()) {
            return Optional.empty();
        }

        InetAddress parsed = IpAddressFormatSupport.parseLiteral(addressPart);
        if (parsed == null) {
            return Optional.empty();
        }
        byte[] addressBytes = parsed.getAddress();

        int maxBits = addressBytes.length * 8;
        int prefixLength = maxBits;
        if (slash >= 0) {
            String prefixPart = trimmed.substring(slash + 1).trim();
            if (prefixPart.isEmpty()) {
                return Optional.empty();
            }
            try {
                prefixLength = Integer.parseInt(prefixPart);
            } catch (NumberFormatException _) {
                return Optional.empty();
            }
        }
        if (prefixLength < 0 || prefixLength > maxBits) {
            return Optional.empty();
        }

        int fullBytes = prefixLength / 8;
        int remainingBits = prefixLength % 8;
        int tailMask = remainingBits > 0 ? ((0xFF << (8 - remainingBits)) & 0xFF) : 0;

        byte[] maskedNetwork = Arrays.copyOf(addressBytes, addressBytes.length);
        if (tailMask != 0) {
            maskedNetwork[fullBytes] = (byte) (maskedNetwork[fullBytes] & tailMask);
        }
        for (int i = fullBytes + (tailMask != 0 ? 1 : 0); i < maskedNetwork.length; i++) {
            maskedNetwork[i] = 0;
        }
        return Optional.of(new CidrBlock(maskedNetwork, fullBytes, tailMask));
    }

    /**
     * Checks whether the given raw IP address bytes fall inside this CIDR block.
     *
     * @param targetBytes raw IPv4 (4-byte) or IPv6 (16-byte) address bytes
     * @return {@code true} when the address matches this CIDR block
     */
    public boolean matches(byte[] targetBytes) {
        if (targetBytes == null || targetBytes.length != network.length) {
            return false;
        }
        for (int i = 0; i < fullBytes; i++) {
            if (targetBytes[i] != network[i]) {
                return false;
            }
        }
        if (tailMask != 0) {
            return (targetBytes[fullBytes] & tailMask) == (network[fullBytes] & tailMask);
        }
        return true;
    }

    /**
     * Checks whether the given IP literal string falls inside this CIDR block without performing DNS lookups.
     *
     * @param ipLiteral IPv4 or IPv6 literal string
     * @return {@code true} when {@code ipLiteral} is a valid IP literal inside this block
     */
    public boolean matches(String ipLiteral) {
        if (ipLiteral == null || ipLiteral.isBlank()) {
            return false;
        }
        InetAddress parsed = IpAddressFormatSupport.parseLiteral(ipLiteral.trim());
        return parsed != null && matches(parsed.getAddress());
    }
}
