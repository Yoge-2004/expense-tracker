package com.example.expensetracker.infrastructure.security.web;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Strategy contract for validating CSRF protection on a specific cookie-authenticated
 * request channel (e.g., API double-submit header or server-rendered form token).
 */
public interface CsrfChannelValidator {

    /**
     * Returns whether this validator applies to the incoming request.
     *
     * @param request the HTTP servlet request
     * @return {@code true} if this validator should inspect the request
     */
    boolean supports(HttpServletRequest request);

    /**
     * Validates the CSRF proof carried by the request.
     *
     * @param request the HTTP servlet request
     * @return {@code true} if the request carries a valid CSRF proof
     */
    boolean isValid(HttpServletRequest request);
}
