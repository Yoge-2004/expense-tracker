package com.example.expensetracker.infrastructure.security.ip;


import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Unit tests for {@link ClientIpResolver}, {@link CidrBlock}, and {@link ForwardedIpExtractor}.
 */
class ClientIpResolverTest {

    @Test
    @DisplayName("Ignores X-Forwarded-For and X-Real-IP when trusted proxies are disabled")
    void disabledTrustedProxyIgnoresAllForwardingHeaders() {
        ClientIpResolver resolver = new ClientIpResolver();
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("127.0.0.1");
        request.addHeader("X-Forwarded-For", "203.0.113.10");
        request.addHeader("X-Real-IP", "198.51.100.20");

        assertThat(resolver.resolve(request)).isEqualTo("127.0.0.1");
    }

    @Test
    @DisplayName("Folds multiple X-Forwarded-For headers in order (RFC 9110) so forged first header cannot win")
    void multipleXForwardedForHeadersAreFoldedInOrder() {
        ClientIpResolver resolver = new ClientIpResolver(
                new TrustedProxyProperties(true, "10.0.0.0/8,127.0.0.1/32", 0));
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.12.34.56");
        request.addHeader("X-Forwarded-For", "198.51.100.99");
        request.addHeader("X-Forwarded-For", "203.0.113.42, 10.0.0.2");

        assertThat(resolver.resolve(request)).isEqualTo("203.0.113.42");
    }

    @Test
    @DisplayName("Supports non-byte-aligned IPv4 and IPv6 CIDR prefixes and IPv4-mapped IPv6 peers")
    void matchesIpv4AndIpv6CidrBlocksAccurately() {
        ClientIpResolver resolver = new ClientIpResolver(
                new TrustedProxyProperties(true, "172.16.0.0/12, 2001:db8:abcd::/48, 127.0.0.1/32", 0));

        MockHttpServletRequest v4Trusted = new MockHttpServletRequest();
        v4Trusted.setRemoteAddr("172.31.255.10");
        v4Trusted.addHeader("X-Forwarded-For", "203.0.113.5");
        assertThat(resolver.resolve(v4Trusted)).isEqualTo("203.0.113.5");

        MockHttpServletRequest v4Outside = new MockHttpServletRequest();
        v4Outside.setRemoteAddr("172.32.0.1");
        v4Outside.addHeader("X-Forwarded-For", "203.0.113.5");
        assertThat(resolver.resolve(v4Outside)).isEqualTo("172.32.0.1");

        MockHttpServletRequest v6Trusted = new MockHttpServletRequest();
        v6Trusted.setRemoteAddr("2001:db8:abcd:1::42");
        v6Trusted.addHeader("X-Forwarded-For", "198.51.100.7");
        assertThat(resolver.resolve(v6Trusted)).isEqualTo("198.51.100.7");

        MockHttpServletRequest mappedLoopback = new MockHttpServletRequest();
        mappedLoopback.setRemoteAddr("::ffff:127.0.0.1");
        mappedLoopback.addHeader("X-Forwarded-For", "203.0.113.88");
        assertThat(resolver.resolve(mappedLoopback)).isEqualTo("203.0.113.88");
    }

    @Test
    @DisplayName("Rejects hex-only hostnames and invalid octets without DNS lookup and skips malformed CIDRs")
    void malformedLiteralsAndInvalidCidrsFailSafelyWithoutDns() {
        ClientIpResolver resolver = new ClientIpResolver(
                new TrustedProxyProperties(true, "not-a-cidr, 127.0.0.1/99, deadbeef/32, 127.0.0.1/32", 0));

        MockHttpServletRequest hexHost = new MockHttpServletRequest();
        hexHost.setRemoteAddr("deadbeef");
        hexHost.addHeader("X-Forwarded-For", "203.0.113.1");
        assertThat(resolver.resolve(hexHost)).isEqualTo("deadbeef");

        MockHttpServletRequest badOctet = new MockHttpServletRequest();
        badOctet.setRemoteAddr("1.2.3.999");
        badOctet.addHeader("X-Forwarded-For", "203.0.113.1");
        assertThat(resolver.resolve(badOctet)).isEqualTo("1.2.3.999");

        // Valid CIDR in the same list still functions
        MockHttpServletRequest validPeer = new MockHttpServletRequest();
        validPeer.setRemoteAddr("127.0.0.1");
        validPeer.addHeader("X-Forwarded-For", "203.0.113.55");
        assertThat(resolver.resolve(validPeer)).isEqualTo("203.0.113.55");
    }

    @Test
    @DisplayName("Falls back to public X-Real-IP only when X-Forwarded-For is absent or hops=0, never bypassing hops>0")
    void realIpFallbackRespectsHopsAndRejectsInternalIps() {
        ClientIpResolver autoResolver = new ClientIpResolver(
                new TrustedProxyProperties(true, "127.0.0.1/32", 0));

        MockHttpServletRequest publicRealIp = new MockHttpServletRequest();
        publicRealIp.setRemoteAddr("127.0.0.1");
        publicRealIp.addHeader("X-Real-IP", "203.0.113.77");
        assertThat(autoResolver.resolve(publicRealIp)).isEqualTo("203.0.113.77");

        MockHttpServletRequest privateRealIp = new MockHttpServletRequest();
        privateRealIp.setRemoteAddr("127.0.0.1");
        privateRealIp.addHeader("X-Real-IP", "10.0.0.5");
        assertThat(autoResolver.resolve(privateRealIp)).isEqualTo("127.0.0.1");

        ClientIpResolver pinnedHopsResolver = new ClientIpResolver(
                new TrustedProxyProperties(true, "127.0.0.1/32", 2));
        MockHttpServletRequest shortChain = new MockHttpServletRequest();
        shortChain.setRemoteAddr("127.0.0.1");
        shortChain.addHeader("X-Forwarded-For", "203.0.113.1");
        shortChain.addHeader("X-Real-IP", "198.51.100.2");
        assertThat(pinnedHopsResolver.resolve(shortChain)).isEqualTo("127.0.0.1");
    }

    @Test
    @DisplayName("Custom ForwardedIpExtractor strategy plugs in via OCP without editing ClientIpResolver")
    void customForwardedIpExtractorOverridesDefaultChain() {
        ForwardedIpExtractor cloudflareExtractor = (req, _) ->
                Optional.ofNullable(req.getHeader("CF-Connecting-IP"));

        ClientIpResolver resolver = new ClientIpResolver(
                new TrustedProxyProperties(true, "127.0.0.1/32", 0),
                List.of(cloudflareExtractor));

        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("127.0.0.1");
        request.addHeader("CF-Connecting-IP", "198.51.100.88");
        request.addHeader("X-Forwarded-For", "203.0.113.1");

        assertThat(resolver.resolve(request)).isEqualTo("198.51.100.88");
    }

    @Test
    @DisplayName("Handles null/blank remoteAddr safely and rejects negative hops in TrustedProxyProperties")
    void nullRemoteAddrAndNegativeHopsAreHandledSafely() {
        ClientIpResolver resolver = new ClientIpResolver();
        assertThat(resolver.resolve(null)).isEqualTo("unknown");

        MockHttpServletRequest blankAddr = new MockHttpServletRequest();
        blankAddr.setRemoteAddr("   ");
        assertThat(resolver.resolve(blankAddr)).isEqualTo("unknown");

        assertThatThrownBy(() -> new TrustedProxyProperties(true, "127.0.0.1/32", -1))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("hops");
    }
}
