package com.example.expensetracker.infrastructure.security;

import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.Optional;

/**
 * Single place that decides which address a request really came from, for rate limiting and
 * for the admin audit trail.
 *
 * <p>Forwarding headers are honoured only when {@code app.trusted-proxy.enabled=true} <em>and</em> the
 * TCP peer is inside {@code app.trusted-proxy.cidrs}. CIDRs are pre-parsed once at startup into
 * immutable {@link CidrBlock} instances using Java 22+ {@link InetAddress#ofLiteral(String)} (never
 * triggering DNS lookups). Multiple {@code X-Forwarded-For} headers are folded in order per
 * RFC 9110 §5.3 before right-to-left selection via {@link ClientIpSelector}. Additional proxy or CDN
 * header strategies can be plugged in as {@link ForwardedIpExtractor} Spring beans without modifying
 * this class.</p>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class ClientIpResolver {

    private static final String UNKNOWN_IP = "unknown";
    private static final TrustedProxyProperties DEFAULT_PROPERTIES =
            new TrustedProxyProperties(false, "127.0.0.1/32,::1/128", 0);

    private final TrustedProxyProperties properties;
    private final List<CidrBlock> trustedCidrs;
    private final List<ForwardedIpExtractor> customExtractors;

    /**
     * Primary Spring constructor resolving optional {@link TrustedProxyProperties} and ordered
     * {@link ForwardedIpExtractor} beans without redundant parameter annotations.
     *
     * @param propertiesProvider       optional trusted-proxy configuration provider
     * @param customExtractorsProvider optional provider of custom forwarded-IP header extractors
     */
    @Autowired
    public ClientIpResolver(
            ObjectProvider<TrustedProxyProperties> propertiesProvider,
            ObjectProvider<ForwardedIpExtractor> customExtractorsProvider) {
        this(
                propertiesProvider != null ? propertiesProvider.getIfAvailable() : null,
                customExtractorsProvider != null ? customExtractorsProvider.orderedStream().toList() : List.of()
        );
    }

    /**
     * Direct constructor for tests or programmatic wiring with explicit properties.
     *
     * @param properties trusted-proxy configuration, or {@code null} for safe defaults (disabled)
     */
    public ClientIpResolver(TrustedProxyProperties properties) {
        this(properties, List.of());
    }

    /**
     * Direct constructor supporting both explicit properties and custom {@link ForwardedIpExtractor} strategies.
     *
     * @param properties       trusted-proxy configuration, or {@code null} for safe defaults (disabled)
     * @param customExtractors ordered custom header extractors evaluated before the default XFF/X-Real-IP chain
     */
    public ClientIpResolver(TrustedProxyProperties properties, List<ForwardedIpExtractor> customExtractors) {
        this.properties = properties != null ? properties : DEFAULT_PROPERTIES;
        this.trustedCidrs = parseCidrs(this.properties.cidrs());
        this.customExtractors = customExtractors != null ? List.copyOf(customExtractors) : List.of();
    }

    /**
     * No-arg constructor using safe defaults (trusted proxies disabled).
     */
    public ClientIpResolver() {
        this((TrustedProxyProperties) null, List.of());
    }

    /**
     * Resolves the effective client IP address for the given HTTP request.
     *
     * @param request incoming HTTP servlet request
     * @return resolved client IP literal, or {@code "unknown"} when unavailable
     */
    public String resolve(HttpServletRequest request) {
        if (request == null) {
            return UNKNOWN_IP;
        }
        String rawRemoteAddr = request.getRemoteAddr();
        if (rawRemoteAddr == null || rawRemoteAddr.isBlank()) {
            return UNKNOWN_IP;
        }
        String remoteAddr = rawRemoteAddr.trim();
        if (!properties.enabled() || trustedCidrs.isEmpty()) {
            return remoteAddr;
        }

        byte[] remoteBytes = parseLiteralBytes(remoteAddr);
        if (remoteBytes == null || !isFromTrustedProxy(remoteBytes)) {
            return remoteAddr;
        }

        for (ForwardedIpExtractor extractor : customExtractors) {
            Optional<String> extracted = extractor.extract(request, properties);
            if (extracted != null && extracted.isPresent()) {
                String candidate = extracted.get().trim();
                if (parseLiteralBytes(candidate) != null) {
                    return candidate;
                }
            }
        }

        String picked = extractFromStandardHeaders(request);
        return picked != null ? picked : remoteAddr;
    }

    private String extractFromStandardHeaders(HttpServletRequest request) {
        String forwardedFor = joinHeaderValues(request, "X-Forwarded-For");
        if (forwardedFor != null) {
            String picked = ClientIpSelector.fromForwardedFor(forwardedFor, properties.hops());
            if (picked != null || properties.hops() > 0) {
                return picked;
            }
        }

        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null) {
            String trimmed = realIp.trim();
            if (parseLiteralBytes(trimmed) != null && !ClientIpSelector.isInternal(trimmed)) {
                return trimmed;
            }
        }
        return null;
    }

    private static String joinHeaderValues(HttpServletRequest request, String headerName) {
        Enumeration<String> headers = request.getHeaders(headerName);
        if (headers == null || !headers.hasMoreElements()) {
            String single = request.getHeader(headerName);
            return (single != null && !single.isBlank()) ? single : null;
        }
        StringBuilder joined = new StringBuilder();
        while (headers.hasMoreElements()) {
            String value = headers.nextElement();
            if (value != null && !value.isBlank()) {
                if (!joined.isEmpty()) {
                    joined.append(", ");
                }
                joined.append(value.trim());
            }
        }
        return joined.isEmpty() ? null : joined.toString();
    }

    private boolean isFromTrustedProxy(byte[] remoteBytes) {
        for (CidrBlock cidr : trustedCidrs) {
            if (cidr.matches(remoteBytes)) {
                return true;
            }
        }
        return false;
    }

    private static List<CidrBlock> parseCidrs(String rawCidrs) {
        if (rawCidrs == null || rawCidrs.isBlank()) {
            return List.of();
        }
        List<CidrBlock> parsed = new ArrayList<>();
        for (String entry : rawCidrs.split(",")) {
            String trimmed = entry.trim();
            if (trimmed.isEmpty()) {
                continue;
            }
            Optional<CidrBlock> block = CidrBlock.parse(trimmed);
            if (block.isPresent()) {
                parsed.add(block.get());
            } else {
                log.warn("Ignoring malformed trusted-proxy CIDR entry: '{}'", trimmed);
            }
        }
        return List.copyOf(parsed);
    }

    private static byte[] parseLiteralBytes(String candidate) {
        if (candidate == null || candidate.isBlank()) {
            return null;
        }
        try {
            return InetAddress.ofLiteral(candidate).getAddress();
        } catch (IllegalArgumentException _) {
            return null;
        }
    }
}
