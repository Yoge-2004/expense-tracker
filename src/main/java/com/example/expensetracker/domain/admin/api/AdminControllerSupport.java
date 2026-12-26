package com.example.expensetracker.domain.admin.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;

/**
 * Package-private helper encapsulating actor extraction, pagination clamping, and hardened
 * no-store / streaming export responses for {@link AdminController}.
 */
final class AdminControllerSupport {

    static final String CACHE_CONTROL_NO_STORE = "no-store";
    static final String PRAGMA_NO_CACHE = "no-cache";
    static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    static final String NOSNIFF_VALUE = "nosniff";

    private final ClientIpResolver clientIpResolver;
    private final Clock clock;

    record AdminRequestContext(User actor, String clientIp, String userAgent) {
    }

    AdminControllerSupport(ClientIpResolver clientIpResolver, Clock clock) {
        this.clientIpResolver = clientIpResolver;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    User requireActor(CustomUserDetails principal) {
        CustomUserDetails resolved = (principal != null && principal.getUser() != null) ? principal : null;
        if (resolved == null) {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() instanceof CustomUserDetails details) {
                resolved = details;
            }
        }
        if (resolved == null || resolved.getUser() == null) {
            throw new BadCredentialsException("Authenticated administrator principal is required.");
        }
        return resolved.getUser();
    }

    AdminRequestContext extractContext(CustomUserDetails principal, HttpServletRequest request) {
        return new AdminRequestContext(requireActor(principal), extractClientIp(request), extractUserAgent(request));
    }

    String extractClientIp(HttpServletRequest request) {
        if (request == null || clientIpResolver == null) {
            return "127.0.0.1";
        }
        String ip = clientIpResolver.resolve(request);
        return ip != null ? ip : "127.0.0.1";
    }

    String extractUserAgent(HttpServletRequest request) {
        return request != null ? request.getHeader(HttpHeaders.USER_AGENT) : null;
    }

    Pageable clampedPage(int page, int size, int maxSize, Sort sort) {
        int boundedSize = Math.clamp(size, 1, maxSize);
        int boundedPage = Math.max(page, 0);
        return sort != null ? PageRequest.of(boundedPage, boundedSize, sort) : PageRequest.of(boundedPage, boundedSize);
    }

    <T> ResponseEntity<T> noStoreOk(T body) {
        return HttpResponseSupport.noStoreOk(body);
    }

    ResponseEntity<byte[]> csvExportResponse(String csv) {
        byte[] bytes = (csv != null ? csv : "").getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"audit-trail-" + clock.millis() + ".csv\"")
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .contentType(MediaType.parseMediaType("text/csv"))
                .body(bytes);
    }

    void prepareNoStoreJsonStream(HttpServletResponse response) {
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setHeader(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE);
        response.setHeader(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE);
        response.setHeader(NOSNIFF_HEADER, NOSNIFF_VALUE);
    }

    ResponseEntity<StreamingResponseBody> sqliteSnapshotResponse(Path file) throws IOException {
        long size;
        try {
            size = Files.size(file);
        } catch (IOException | RuntimeException ex) {
            Files.deleteIfExists(file);
            throw ex;
        }
        StreamingResponseBody stream = out -> {
            try (InputStream in = Files.newInputStream(file)) {
                in.transferTo(out);
            } finally {
                Files.deleteIfExists(file);
            }
        };
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expense_tracker_snapshot.sqlite\"")
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .contentType(MediaType.parseMediaType("application/x-sqlite3"))
                .contentLength(size)
                .body(stream);
    }
}
