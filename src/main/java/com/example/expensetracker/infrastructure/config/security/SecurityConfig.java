package com.example.expensetracker.infrastructure.config.security;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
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

import com.example.expensetracker.infrastructure.security.web.BrowserCsrfFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.web.RestAccessDeniedHandler;
import com.example.expensetracker.infrastructure.security.web.RestAuthenticationEntryPoint;

/**
 * Spring Security filter-chain, stateless session, externalized CSP header, CSRF,
 * and extensible route authorization configuration.
 */
@Slf4j
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final BrowserCsrfFilter browserCsrfFilter;
    private final RestAuthenticationEntryPoint restAuthenticationEntryPoint;
    private final RestAccessDeniedHandler restAccessDeniedHandler;
    private final ObjectProvider<CspProperties> cspPropertiesProvider;
    private final ObjectProvider<SecurityRouteContributor> routeContributors;

    @Value("${app.security.swagger-public:true}")
    private boolean swaggerPublic = true;

    @Bean
    // Spring's default session-backed CSRF is replaced by BrowserCsrfFilter (HMAC double-submit) for cookie sessions.
    /** Executes {@code securityFilterChain} (security filter chain). */
    @SuppressWarnings("java:S4502")
    public SecurityFilterChain securityFilterChain(HttpSecurity http) {
        String cspPolicy = cspPropertiesProvider.getIfAvailable(CspProperties::defaults).buildPolicyHeader();
        log.info("Configuring Spring SecurityFilterChain with stateless JWT authentication, RBAC, and security headers");

        http
                .cors(Customizer.withDefaults())
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> {
                    auth
                            .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                            .requestMatchers(HttpMethod.GET,
                                    "/api/users/check-username",
                                    "/api/users/suggest-usernames",
                                    "/api/auth/config"
                            ).permitAll()
                            .requestMatchers(HttpMethod.POST,
                                    "/api/auth/login",
                                    "/api/auth/register",
                                    "/api/auth/logout",
                                    "/api/auth/signup/send-otp",
                                    "/api/auth/forgot-password",
                                    "/api/auth/oauth/google"
                            ).permitAll()
                            .requestMatchers(HttpMethod.PUT, "/api/auth/reset-password").permitAll()
                            .requestMatchers(
                                    "/",
                                    "/*.html",
                                    "/sw.js",
                                    "/frontend/**",
                                    "/lite",
                                    "/lite/**",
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
                                    "/api/webauthn/login/**",
                                    "/api/webauthn/recovery/**",
                                    "/api/health",
                                    "/api/health/**",
                                    "/actuator/health",
                                    "/actuator/health/**",
                                    "/actuator/info",
                                    "/api/sync/**",
                                    "/api/internal/ml/**"
                            ).permitAll();

                    var swaggerRoutes = auth.requestMatchers(
                            "/swagger-ui/**",
                            "/swagger-ui.html",
                            "/v3/api-docs/**",
                            "/v3/api-docs",
                            "/swagger-resources/**",
                            "/webjars/**"
                    );
                    if (swaggerPublic) {
                        swaggerRoutes.permitAll();
                    } else {
                        swaggerRoutes.hasAnyRole("ADMIN", "SUPER_ADMIN");
                    }

                    auth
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
                            .requestMatchers(
                                    "/api/admin/metrics/purge-cache",
                                    "/api/admin/users/*/details",
                                    "/api/admin/users/*/status",
                                    "/api/admin/users/*/revoke-sessions",
                                    "/api/admin/audit-logs",
                                    "/api/admin/ml/feedback/*/review",
                                    "/api/admin/ml/test-prediction",
                                    "/api/admin/ml/retrain/logs",
                                    "/api/admin/resilience/**",
                                    "/api/admin/system/**"
                            ).hasAnyRole("ADMIN", "SUPER_ADMIN")
                            .requestMatchers("/api/admin/**").hasAnyRole("ADMIN", "SUPER_ADMIN", "SUPPORT");

                    // OCP extension point: domain modules may register additional route rules as Spring beans.
                    routeContributors.orderedStream().forEach(contributor -> contributor.configure(auth));

                    auth.anyRequest().authenticated();
                })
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
                        .contentSecurityPolicy(csp -> csp.policyDirectives(cspPolicy))
                )
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(browserCsrfFilter, JwtAuthenticationFilter.class);

        return http.build();
    }

    /** Executes {@code jwtFilterServletRegistration} (jwt filter servlet registration). */
    @Bean
    public FilterRegistrationBean<JwtAuthenticationFilter> jwtFilterServletRegistration(JwtAuthenticationFilter filter) {
        FilterRegistrationBean<JwtAuthenticationFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    /** Executes {@code browserCsrfFilterServletRegistration} (browser csrf filter servlet registration). */
    @Bean
    public FilterRegistrationBean<BrowserCsrfFilter> browserCsrfFilterServletRegistration(BrowserCsrfFilter filter) {
        FilterRegistrationBean<BrowserCsrfFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }
}
