package com.example.expensetracker.domain.notification.api;

import com.example.expensetracker.domain.notification.dto.NotificationInboxDto;
import com.example.expensetracker.domain.notification.dto.NotificationPreferenceDto;
import com.example.expensetracker.domain.notification.dto.NotificationRequests;
import com.example.expensetracker.domain.notification.service.NotificationService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.lang.reflect.Method;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = NotificationController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class NotificationControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;
    @Autowired MockMvc mockMvc;
    @MockitoBean NotificationService notificationService;
    @MockitoBean UserProfileService userService;
    @MockitoBean UserSecurity userSecurity;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = new User();
        testUser.setId(7L);
        testUser.setEmail("owner@example.com");
        when(userService.findById(7L)).thenReturn(Optional.of(testUser));
    }

    @Test
    @DisplayName("GET /api/notifications/user/{userId} returns inbox with no-store headers")
    void inbox_returnsInboxWithNoStoreHeaders() throws Exception {
        when(notificationService.getInbox(testUser, 25))
                .thenReturn(new NotificationInboxDto(3L, List.of()));

        mockMvc.perform(get("/api/notifications/user/7").param("limit", "25"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.unreadCount").value(3));
    }

    @Test
    @DisplayName("GET /api/notifications/user/{userId} rejects out-of-range limit with 400")
    void inbox_rejectsOutOfRangeLimit() throws Exception {
        mockMvc.perform(get("/api/notifications/user/7").param("limit", "0"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/notifications/user/7").param("limit", "201"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(notificationService);
    }

    @Test
    @DisplayName("GET /api/notifications/user/{userId} returns 403 when UserSecurity denies access")
    void inbox_foreignUser_returnsForbidden() throws Exception {
        doThrow(new AccessDeniedException("Forbidden")).when(userSecurity).validateUserAccess(99L);

        mockMvc.perform(get("/api/notifications/user/99"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(notificationService);
    }

    @Test
    @DisplayName("POST /api/notifications/user/{userId}/read supports explicit IDs and empty body")
    void markRead_supportsIdsAndEmptyBody() throws Exception {
        when(notificationService.markRead(testUser, List.of(10L, 11L))).thenReturn(2);
        when(notificationService.markRead(testUser, null)).thenReturn(5);

        mockMvc.perform(post("/api/notifications/user/7/read")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ids\":[10,11]}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.updated").value(2));

        mockMvc.perform(post("/api/notifications/user/7/read"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updated").value(5));
    }

    @Test
    @DisplayName("POST /api/notifications/user/{userId}/read rejects non-positive notification IDs with 400")
    void markRead_rejectsNonPositiveId() throws Exception {
        mockMvc.perform(post("/api/notifications/user/7/read")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"ids\":[0]}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(notificationService);
    }

    @Test
    @DisplayName("DELETE /api/notifications/user/{userId}/{id} deletes notification with 204 and no-store")
    void deleteNotification_returnsNoContent() throws Exception {
        mockMvc.perform(delete("/api/notifications/user/7/42"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));

        verify(notificationService).deleteNotification(testUser, 42L);
    }

    @Test
    @DisplayName("DELETE /api/notifications/user/{userId} clears all notifications")
    void clearAll_returnsDeletedCount() throws Exception {
        when(notificationService.clearAll(testUser)).thenReturn(4);

        mockMvc.perform(delete("/api/notifications/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.deleted").value(4));
    }

    @Test
    @DisplayName("GET & PUT /preferences return lists and handle null fallback safely")
    void preferences_getAndUpdateWithNullFallback() throws Exception {
        NotificationPreferenceDto pref = new NotificationPreferenceDto(
                "BUDGET_WARNING", "Budget", "Alerts", true, false);
        when(notificationService.getPreferences(testUser)).thenReturn(null);
        when(notificationService.updatePreferences(testUser, List.of("BUDGET_WARNING")))
                .thenReturn(List.of(pref));

        mockMvc.perform(get("/api/notifications/user/7/preferences"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(put("/api/notifications/user/7/preferences")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"disabledTypes\":[\"BUDGET_WARNING\"]}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$[0].type").value("BUDGET_WARNING"));
    }

    @Test
    @DisplayName("POST /devices registers valid push device with no-store headers")
    void registerDevice_validPayload_returnsOk() throws Exception {
        mockMvc.perform(post("/api/notifications/user/7/devices")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"ExponentPushToken[abc123]\",\"platform\":\"ANDROID\",\"appVersion\":\"1.2.0\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));

        verify(notificationService).registerDevice(testUser, "ExponentPushToken[abc123]", "ANDROID", "1.2.0");
    }

    @Test
    @DisplayName("POST /devices rejects invalid platform or blank token with 400")
    void registerDevice_invalidPayload_returnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/notifications/user/7/devices")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"ExponentPushToken[abc]\",\"platform\":\"WINDOWS_95\",\"appVersion\":\"1.0\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/notifications/user/7/devices")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\":\"   \",\"platform\":\"IOS\"}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(notificationService);
    }

    @Test
    @DisplayName("DELETE /devices unregisters valid token and rejects blank or oversized tokens")
    void unregisterDevice_validatesToken() throws Exception {
        mockMvc.perform(delete("/api/notifications/user/7/devices")
                        .param("token", "ExponentPushToken[abc123]"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"));

        verify(notificationService).unregisterDevice(testUser, "ExponentPushToken[abc123]");

        mockMvc.perform(delete("/api/notifications/user/7/devices").param("token", "   "))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/notifications/user/7/devices")
                        .param("token", "t".repeat(NotificationController.MAX_TOKEN_LENGTH + 1)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST /test dispatches test notification with no-store headers")
    void test_dispatchesNotification() throws Exception {
        when(notificationService.sendTest(testUser)).thenReturn(true);

        mockMvc.perform(post("/api/notifications/user/7/test"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.sent").value(true));
    }

    @Test
    @DisplayName("NotificationRequests.Device.toString() redacts push token")
    void deviceRequest_redactsTokenInToString() {
        NotificationRequests.Device device = new NotificationRequests.Device(
                "ExponentPushToken[super-secret-device-token]", "ANDROID", "1.4.0");
        String rendered = device.toString();

        assertFalse(rendered.contains("super-secret-device-token"));
        assertTrue(rendered.contains("[REDACTED]"));
    }

    @Test
    @DisplayName("All 7 mutation and test-push endpoints declare @RateLimited annotations")
    void endpoints_declareRateLimitedAnnotations() throws Exception {
        assertRateLimit(
                NotificationController.class.getMethod("markRead", Long.class, NotificationRequests.MarkRead.class),
                "notif-mark-read", 60, 60);
        assertRateLimit(
                NotificationController.class.getMethod("deleteNotification", Long.class, Long.class),
                "notif-delete", 60, 60);
        assertRateLimit(
                NotificationController.class.getMethod("clearAll", Long.class),
                "notif-clear-all", 15, 60);
        assertRateLimit(
                NotificationController.class.getMethod("updatePreferences", Long.class, NotificationRequests.Preferences.class),
                "notif-preferences-update", 30, 60);
        assertRateLimit(
                NotificationController.class.getMethod("registerDevice", Long.class, NotificationRequests.Device.class),
                "notif-device-register", 20, 60);
        assertRateLimit(
                NotificationController.class.getMethod("unregisterDevice", Long.class, String.class),
                "notif-device-unregister", 20, 60);
        assertRateLimit(
                NotificationController.class.getMethod("test", Long.class),
                "notif-test-push", 5, 60);
    }

    private static void assertRateLimit(Method method, String expectedKey, int expectedMax, int expectedWindow) {
        RateLimited limit = method.getAnnotation(RateLimited.class);
        assertNotNull(limit, () -> "Missing @RateLimited on " + method.getName());
        assertEquals(expectedKey, limit.key());
        assertEquals(expectedMax, limit.maxRequests());
        assertEquals(expectedWindow, limit.windowSeconds());
    }
}
