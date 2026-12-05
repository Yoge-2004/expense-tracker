package com.example.expensetracker.infrastructure.config;

import jakarta.servlet.DispatcherType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpMethod;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.boot.web.servlet.FilterRegistrationBean;

import com.example.expensetracker.infrastructure.security.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.BrowserCsrfFilter;
import com.example.expensetracker.infrastructure.security.RestAccessDeniedHandler;
import com.example.expensetracker.infrastructure.security.RestAuthenticationEntryPoint;


/**
 * Spring Security filter-chain, stateless session, CSP header, CSRF, and public-endpoint authorization configuration.
 */
@Slf4j
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {
    private static final String CSP_POLICY =
            "default-src 'self'; " +
            "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://accounts.google.com; " +
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; " +
            "font-src 'self' data: https://fonts.gstatic.com; " +
            "img-src 'self' data: https://images.unsplash.com https://*.googleusercontent.com " +
            "https://cozy-narwhal-3099ad.netlify.app; " +
            "connect-src 'self' https://accounts.google.com https://ipapi.co https://open.er-api.com " +
            "https://yoge-2004-expense-tracker-backend.hf.space; " +
            "frame-src 'self' blob: https://accounts.google.com; " +
            "frame-ancestors 'self'; " +
            "object-src 'none'; " +
            "base-uri 'self';";

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final BrowserCsrfFilter browserCsrfFilter;
    private final RestAuthenticationEntryPoint restAuthenticationEntryPoint;
    private final RestAccessDeniedHandler restAccessDeniedHandler;

    @Bean
    @SuppressWarnings("java:S4502")
    public SecurityFilterChain securityFilterChain(HttpSecurity http) {
        log.info("Configuring Spring SecurityFilterChain with stateless JWT authentication, RBAC, and security headers");

        http
                .cors(Customizer.withDefaults())
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/users/*/avatar").permitAll()
                        .requestMatchers("/api/auth/session").authenticated()
                        .requestMatchers(
                                "/",
                                "/*.html",
                                "/sw.js",
                                "/frontend/**",
                                "/css/**",
                                "/js/**",
                                "/assets/**",
                                "/images/**",
                                "/favicon.ico",
                                "/manifest.json",
                                "/robots.txt",
                                "/sitemap.xml",
                                "/error",
                                "/error/**",
                                "/api/auth/**",
                                "/api/webauthn/login/**",
                                "/api/webauthn/recovery/**",
                                "/api/users/suggest-usernames",
                                "/api/health",
                                "/api/health/**",
                                "/actuator/health",
                                "/actuator/health/**",
                                "/actuator/info",
                                "/api/sync/**",
                                "/api/internal/ml/**",
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/v3/api-docs/**",
                                "/v3/api-docs",
                                "/swagger-resources/**",
                                "/webjars/**"
                        ).permitAll()
                        .requestMatchers("/actuator/**").hasRole("SUPER_ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/admin/users").hasRole("SUPER_ADMIN")
                        .requestMatchers(HttpMethod.PUT, "/api/admin/users/*").hasRole("SUPER_ADMIN")
                        .requestMatchers(HttpMethod.DELETE, "/api/admin/users/*").hasRole("SUPER_ADMIN")
                        .requestMatchers(
                                "/api/admin/users/*/role",
                                "/api/admin/resilience/hf-backup",
                                "/api/admin/notifications/broadcast",
                                "/api/admin/ml/retrain/trigger",
                                "/api/admin/audit-logs/export",
                                "/api/admin/expenses",
                                "/api/admin/incomes",
                                "/api/admin/data/**",
                                "/api/admin/database/**"
                        ).hasRole("SUPER_ADMIN")
                        .requestMatchers("/api/admin/**").hasAnyRole("ADMIN", "SUPER_ADMIN", "SUPPORT")
                        .anyRequest().authenticated()
                )
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(restAuthenticationEntryPoint)
                        .accessDeniedHandler(restAccessDeniedHandler)
                )
                .formLogin(AbstractHttpConfigurer::disable)
                .headers(headers -> headers
                        .contentTypeOptions(Customizer.withDefaults())
                        .frameOptions(HeadersConfigurer.FrameOptionsConfig::sameOrigin)
                        .httpStrictTransportSecurity(hsts -> hsts.includeSubDomains(true).maxAgeInSeconds(31536000).preload(true))
                        .referrerPolicy(referrer -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .contentSecurityPolicy(csp -> csp.policyDirectives(CSP_POLICY))
                        .addHeaderWriter(new org.springframework.security.web.header.writers.StaticHeadersWriter(
                                "Alt-Svc", "h3=\":443\"; ma=86400, h3-29=\":443\"; ma=86400"
                        ))
                )
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(browserCsrfFilter, JwtAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public FilterRegistrationBean<JwtAuthenticationFilter> jwtFilterServletRegistration(JwtAuthenticationFilter filter) {
        FilterRegistrationBean<JwtAuthenticationFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    public FilterRegistrationBean<BrowserCsrfFilter> browserCsrfFilterServletRegistration(BrowserCsrfFilter filter) {
        FilterRegistrationBean<BrowserCsrfFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }
}
