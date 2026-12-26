package com.example.expensetracker.infrastructure.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import java.net.URI;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Web slice and unit tests for {@link HomeController}.
 */
@WebMvcTest(
        controllers = HomeController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class HomeControllerTest {

    @MockitoBean
    BrowserSessionCookieService browserSessionCookieService;

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtService jwtService;

    @MockitoBean
    private CustomUserDetailsService customUserDetailsService;

    @Test
    @DisplayName("GET / redirects (302) to /swagger-ui.html with no-store and nosniff headers")
    void rootRedirectsToSwaggerUi() throws Exception {
        mockMvc.perform(get("/"))
                .andExpect(status().isFound())
                .andExpect(redirectedUrl("/swagger-ui.html"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    @DisplayName("HEAD / responds with 302 and defensive headers for uptime probes")
    void headRootReturnsRedirectWithHeaders() throws Exception {
        mockMvc.perform(head("/"))
                .andExpect(status().isFound())
                .andExpect(redirectedUrl("/swagger-ui.html"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    @DisplayName("GET / returns 200 JSON status payload when Swagger UI is disabled")
    void rootReturnsJsonStatusWhenSwaggerDisabled() {
        HomeController controller = new HomeController(false, "/swagger-ui.html");

        ResponseEntity<?> response = controller.index();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(MediaType.APPLICATION_JSON, response.getHeaders().getContentType());
        assertNull(response.getHeaders().getLocation());
        assertEquals("no-store", response.getHeaders().getCacheControl());
        assertEquals("no-cache", response.getHeaders().getPragma());
        assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
        assertEquals(Map.of("service", "expense-tracker-api", "status", "UP"), response.getBody());
    }

    @Test
    @DisplayName("GET / honors custom safe relative springdoc.swagger-ui.path")
    void rootHonorsCustomRelativeSwaggerPath() {
        HomeController controller = new HomeController(true, "/docs/swagger-ui");

        ResponseEntity<?> response = controller.index();

        assertEquals(HttpStatus.FOUND, response.getStatusCode());
        assertEquals(URI.create("/docs/swagger-ui"), response.getHeaders().getLocation());
        assertEquals("no-store", response.getHeaders().getCacheControl());
        assertEquals("no-cache", response.getHeaders().getPragma());
        assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {
            "   ",
            "//evil.example/phish",
            "https://evil.example/swagger-ui.html",
            "http://evil.example",
            "swagger-ui.html",
            "/docs\\evil",
            "/docs\r\nSet-Cookie: a=b",
            "/docs with space"
    })
    @DisplayName("Unsafe or malformed swagger-ui.path values fall back to /swagger-ui.html")
    void unsafeSwaggerPathsFallBackToDefault(String unsafePath) {
        HomeController controller = new HomeController(true, unsafePath);

        ResponseEntity<?> response = controller.index();

        assertEquals(HttpStatus.FOUND, response.getStatusCode());
        assertEquals(URI.create(HomeController.DEFAULT_SWAGGER_UI_PATH), response.getHeaders().getLocation());
    }
}
