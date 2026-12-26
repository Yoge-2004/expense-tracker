package com.example.expensetracker.infrastructure.security.ip;

import jakarta.servlet.http.HttpServletRequest;

import java.util.Optional;

/**
 * OCP extension strategy for extracting the client IP address from trusted proxy headers
 * (for example, RFC 7239 {@code Forwarded}, Cloudflare {@code CF-Connecting-IP}, or Fastly
 * {@code Fastly-Client-IP}) without modifying {@link ClientIpResolver}.
 *
 * <p>Implementations are invoked only after {@link ClientIpResolver} has already verified that
 * {@code app.trusted-proxy.enabled=true} and the direct TCP peer falls inside a configured
 * trusted proxy CIDR block.</p>
 *
 * @author Yogeshwaran
 */
@FunctionalInterface
public interface ForwardedIpExtractor {

    /**
     * Attempts to extract a validated client IP literal from the incoming request headers.
     *
     * @param request    the incoming servlet request from a verified trusted proxy
     * @param properties the active trusted-proxy configuration
     * @return an {@link Optional} containing the extracted IP literal, or empty to defer to the next extractor
     */
    Optional<String> extract(HttpServletRequest request, TrustedProxyProperties properties);
}
