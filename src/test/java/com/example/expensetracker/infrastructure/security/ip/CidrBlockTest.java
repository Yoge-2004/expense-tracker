package com.example.expensetracker.infrastructure.security.ip;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.InetAddress;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * Unit tests for {@link CidrBlock} covering IPv4/IPv6 boundary masking,
 * malformed inputs, address-family isolation, and immutability.
 */
class CidrBlockTest {

    @Test
    void ipv4NonByteAlignedSubnetMasksHostBitsAndChecksBoundaries() {
        CidrBlock block = CidrBlock.parse("192.168.10.200/25").orElseThrow();
        CidrBlock canonical = CidrBlock.parse("192.168.10.128/25").orElseThrow();

        assertEquals(canonical, block);
        assertEquals(canonical.hashCode(), block.hashCode());
        assertTrue(block.matches("192.168.10.128"));
        assertTrue(block.matches("192.168.10.255"));
        assertFalse(block.matches("192.168.10.127"));
        assertFalse(block.matches("192.168.11.128"));
    }

    @Test
    void ipv4ExactHostAndWildcardZeroPrefixWork() {
        CidrBlock single = CidrBlock.parse("127.0.0.1").orElseThrow();
        assertTrue(single.matches(" 127.0.0.1 "));
        assertFalse(single.matches("127.0.0.2"));

        CidrBlock allV4 = CidrBlock.parse("10.20.30.40/0").orElseThrow();
        assertTrue(allV4.matches("0.0.0.0"));
        assertTrue(allV4.matches("255.255.255.255"));
        assertFalse(allV4.matches("::1"));
    }

    @Test
    void ipv6SubnetsMatchWithinPrefixAndRejectIpv4() {
        CidrBlock v6 = CidrBlock.parse("2001:db8:abcd::1234/48").orElseThrow();
        assertTrue(v6.matches("2001:db8:abcd::"));
        assertTrue(v6.matches("2001:db8:abcd:ffff::1"));
        assertFalse(v6.matches("2001:db8:abce::1"));
        assertFalse(v6.matches("10.0.0.1"));

        CidrBlock loopback = CidrBlock.parse("::1/128").orElseThrow();
        assertTrue(loopback.matches("::1"));
        assertFalse(loopback.matches("::2"));
    }

    @Test
    void parseRejectsMalformedAndOutOfRangeCidrs() {
        assertEquals(Optional.empty(), CidrBlock.parse(null));
        assertEquals(Optional.empty(), CidrBlock.parse("   "));
        assertEquals(Optional.empty(), CidrBlock.parse("/24"));
        assertEquals(Optional.empty(), CidrBlock.parse("10.0.0.0/"));
        assertEquals(Optional.empty(), CidrBlock.parse("10.0.0.0/abc"));
        assertEquals(Optional.empty(), CidrBlock.parse("10.0.0.0/-1"));
        assertEquals(Optional.empty(), CidrBlock.parse("10.0.0.0/33"));
        assertEquals(Optional.empty(), CidrBlock.parse("::1/129"));
        assertEquals(Optional.empty(), CidrBlock.parse("not-an-ip/24"));
        assertEquals(Optional.empty(), CidrBlock.parse("localhost/8"));
    }

    @Test
    void parseRejectsShorthandAndLeadingZeroIpv4() {
        // InetAddress.ofLiteral accepts these shorthand forms ("10/8" would silently become 0.0.0.0/8).
        for (String bad : new String[]{"10/8", "10.1/16", "10.0.1/24", "010.0.0.0/8", "1.2.3.4.5/32", "10"}) {
            assertEquals(Optional.empty(), CidrBlock.parse(bad), bad);
        }
        CidrBlock tenSlash8 = CidrBlock.parse("10.0.0.0/8").orElseThrow();
        assertFalse(tenSlash8.matches("10.1"));
        assertFalse(tenSlash8.matches("010.0.0.1"));
        assertTrue(tenSlash8.matches("10.0.0.1"));
    }

    @Test
    void matchesHandlesNullBlankMalformedAndDefensiveCopies() {
        CidrBlock block = CidrBlock.parse("10.0.0.0/8").orElseThrow();
        assertFalse(block.matches((byte[]) null));
        assertFalse(block.matches((String) null));
        assertFalse(block.matches("   "));
        assertFalse(block.matches("invalid-host"));
        assertFalse(block.matches(InetAddress.ofLiteral("::1").getAddress()));

        byte[] copy = block.network();
        copy[0] = (byte) 99;
        assertArrayEquals(new byte[]{10, 0, 0, 0}, block.network());
        assertTrue(block.matches("10.1.2.3"));
        assertNotEquals(block, CidrBlock.parse("10.0.0.0/16").orElseThrow());
        assertTrue(block.toString().contains("fullBytes=1"));
    }
}
