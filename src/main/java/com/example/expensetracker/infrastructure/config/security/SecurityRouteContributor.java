package com.example.expensetracker.infrastructure.config.security;

import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AuthorizeHttpRequestsConfigurer;

/**
 * Extension point allowing domain modules to contribute HTTP authorization rules
 * to {@link SecurityConfig} without modifying the central security configuration (OCP).
 */
@FunctionalInterface
public interface SecurityRouteContributor {

    /**
     * Registers route authorization matchers onto the shared Spring Security registry.
     *
     * @param auth the authorization registry being configured
     */
    void configure(AuthorizeHttpRequestsConfigurer<HttpSecurity>.AuthorizationManagerRequestMatcherRegistry auth);
}
