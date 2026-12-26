package com.example.expensetracker.infrastructure.security.ip;


import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ClientIpSelectorTest {

    @Test
    void clientCannotChooseItsOwnAddressByPrependingEntries() {
        // proxies append, so anything on the left was typed by the client
        assertEquals("203.0.113.7", ClientIpSelector.fromForwardedFor("1.1.1.1, 203.0.113.7, 10.0.0.5", 0));
        assertEquals("203.0.113.7", ClientIpSelector.fromForwardedFor("1.1.1.1, 2.2.2.2, 203.0.113.7", 0));
    }

    @Test
    void singleEntryIsUsedWhenPublic() {
        assertEquals("198.51.100.20", ClientIpSelector.fromForwardedFor("198.51.100.20", 0));
    }

    @Test
    void internalHopsAreSkippedFromTheRight() {
        assertEquals("203.0.113.7",
                ClientIpSelector.fromForwardedFor("203.0.113.7, 10.8.0.1, 172.16.4.4, 192.168.1.9, 127.0.0.1", 0));
        assertEquals("203.0.113.7", ClientIpSelector.fromForwardedFor("203.0.113.7, 100.64.0.9, 169.254.1.1", 0));
    }

    @Test
    void onlyInternalAddressesYieldNothing() {
        assertNull(ClientIpSelector.fromForwardedFor("10.0.0.1, 127.0.0.1", 0));
        assertNull(ClientIpSelector.fromForwardedFor("", 0));
        assertNull(ClientIpSelector.fromForwardedFor(null, 0));
    }

    @Test
    void garbageEntriesAreNeverReturnedAndStopLeftwardTraversal() {
        assertNull(ClientIpSelector.fromForwardedFor("evil.example.com", 0));
        assertNull(ClientIpSelector.fromForwardedFor("999.1.1.1", 0));
        assertNull(ClientIpSelector.fromForwardedFor("1.2.3.4:8080", 0));
        assertEquals("203.0.113.7", ClientIpSelector.fromForwardedFor("not-an-ip, 203.0.113.7", 0));
        // A broken/unknown hop to the right must stop traversal so attacker-prepended entries cannot leak through.
        assertNull(ClientIpSelector.fromForwardedFor("1.1.1.1, unknown, 10.0.0.5", 0));
        assertNull(ClientIpSelector.fromForwardedFor("1.1.1.1, , 10.0.0.5", 0));
    }

    @Test
    void ipv6ClientsAreRecognisedAndCanonicalizedPerRfc5952() {
        assertEquals("2001:db8::7", ClientIpSelector.fromForwardedFor("2001:db8::7, fd00::1", 0));
        assertEquals("2001:db8::7", ClientIpSelector.fromForwardedFor("2001:0DB8:0000:0000:0000:0000:0000:0007, fd00::1", 0));
        assertEquals("2001:db8:0:1:1:1:1:1", ClientIpSelector.fromForwardedFor("2001:0db8:0000:1:1:1:1:1", 0));
        assertEquals("203.0.113.7", ClientIpSelector.fromForwardedFor("::ffff:203.0.113.7, ::ffff:10.0.0.5", 0));
        assertNull(ClientIpSelector.fromForwardedFor("::1, fe80::1, fec0::1, ff02::1, 100::1", 0));
    }

    @Test
    void pinnedHopCountReadsFromTheRightAndPreservesTrailingEmpties() {
        // hops=2: the client entry sits two places from the right
        assertEquals("203.0.113.7", ClientIpSelector.fromForwardedFor("9.9.9.9, 203.0.113.7, 40.40.40.40", 2));
        assertEquals("40.40.40.40", ClientIpSelector.fromForwardedFor("9.9.9.9, 203.0.113.7, 40.40.40.40", 1));
        assertNull(ClientIpSelector.fromForwardedFor("203.0.113.7", 2));
        // Trailing empty slot occupies hop 1 and must not silently shift left to 203.0.113.7
        assertNull(ClientIpSelector.fromForwardedFor("203.0.113.7, ", 1));
        assertEquals("203.0.113.7", ClientIpSelector.fromForwardedFor("203.0.113.7, ", 2));
    }

    @Test
    void negativeHopsThrowsIllegalArgumentException() {
        assertThrows(IllegalArgumentException.class,
                () -> ClientIpSelector.fromForwardedFor("203.0.113.7", -1));
    }

    @Test
    void literalDetectionRejectsHostnamesPortsAndLeadingZeroOctetsWithoutDns() {
        assertTrue(ClientIpSelector.isIpLiteral("8.8.8.8"));
        assertTrue(ClientIpSelector.isIpLiteral("2001:db8::1"));
        assertTrue(ClientIpSelector.isIpLiteral("::ffff:192.0.2.1"));
        assertFalse(ClientIpSelector.isIpLiteral("8.8.8"));
        assertFalse(ClientIpSelector.isIpLiteral("010.0.0.1"));
        assertFalse(ClientIpSelector.isIpLiteral("1.2.3.4:80"));
        assertFalse(ClientIpSelector.isIpLiteral(":::"));
        assertFalse(ClientIpSelector.isIpLiteral("localhost"));
        assertFalse(ClientIpSelector.isIpLiteral(" "));
        assertTrue(ClientIpSelector.isInternal("evil.example.com"));
        assertTrue(ClientIpSelector.isInternal((String) null));
    }
}
