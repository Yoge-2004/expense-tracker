package com.example.expensetracker.common.web;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Map;

/**
 * Shared HTTP response helpers ensuring sensitive API responses emit consistent
 * {@code Cache-Control: no-store}, {@code Pragma: no-cache}, and {@code X-Content-Type-Options: nosniff}
 * security headers (DRY).
 */
public final class HttpResponseSupport {

    public static final String CACHE_CONTROL_NO_STORE = "no-store";
    public static final String PRAGMA_NO_CACHE = "no-cache";
    public static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    public static final String NOSNIFF_VALUE = "nosniff";

    private HttpResponseSupport() {}

    /**
     * Returns an HTTP 200 {@link ResponseEntity.BodyBuilder} pre-configured with no-store security headers.
     *
     * @return response builder with no-store headers
     */
    public static ResponseEntity.BodyBuilder noStoreOk() {
        return noStoreStatus(HttpStatus.OK);
    }

    /**
     * Returns an HTTP 200 response carrying {@code body} with no-store security headers.
     *
     * @param body response payload
     * @param <T>  payload type
     * @return HTTP 200 response entity
     */
    public static <T> ResponseEntity<T> noStoreOk(T body) {
        return noStoreStatus(HttpStatus.OK, body);
    }

    /**
     * Returns an HTTP 200 map response defaulting a {@code null} body to an empty map.
     *
     * @param body nullable map payload
     * @return HTTP 200 response entity with non-null map body
     */
    public static ResponseEntity<Map<String, Object>> noStoreMapOk(Map<String, Object> body) {
        return noStoreOk(body != null ? body : Map.of());
    }

    /**
     * Returns a {@link ResponseEntity.BodyBuilder} for {@code status} with no-store security headers.
     *
     * @param status HTTP status
     * @return response builder with no-store headers
     */
    public static ResponseEntity.BodyBuilder noStoreStatus(HttpStatus status) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE);
    }

    /**
     * Returns a response for {@code status} carrying {@code body} with no-store security headers.
     *
     * @param status HTTP status
     * @param body   response payload
     * @param <T>    payload type
     * @return response entity
     */
    public static <T> ResponseEntity<T> noStoreStatus(HttpStatus status, T body) {
        return noStoreStatus(status).body(body);
    }
}
