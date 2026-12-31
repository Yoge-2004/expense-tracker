package com.example.expensetracker.domain.admin.api;

import com.example.expensetracker.domain.admin.api.AdminControllerSupport.AdminRequestContext;
import com.example.expensetracker.domain.admin.dto.user.AdminPermissionsDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserCreateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDetailDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserRoleUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserStatusUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserUpdateRequest;
import com.example.expensetracker.domain.admin.service.users.AdminUserService;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Clock;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * Controller exposing operator permissions and full administrative user lifecycle and
 * moderation endpoints under {@code /api/admin} (SRP, &lt;= 250 LOC).
 *
 * @author Yogeshwaran
 */
@Slf4j
@Tag(name = "Admin Operations", description = "Operator permissions and user account moderation")
@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final AdminUserService adminUserService;
    private final AdminControllerSupport support;

    /** Spring constructor wiring user administration, IP resolution, and optional UTC clock. */
    @Autowired
    public AdminController(
            AdminUserService adminUserService,
            ClientIpResolver clientIpResolver,
            ObjectProvider<Clock> clockProvider) {
        this.adminUserService = adminUserService;
        this.support = new AdminControllerSupport(
                clientIpResolver,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC()
        );
    }

    /** Handles HTTP GET {@code /me/permissions} to return the active operator RBAC matrix. */
    @Operation(summary = "Get admin permissions matrix", description = "Returns dynamic RBAC authority permissions for the active operator")
    @ApiResponse(responseCode = "200", description = "Operator permission matrix returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/me/permissions")
    public ResponseEntity<AdminPermissionsDto> getPermissions(@AuthenticationPrincipal CustomUserDetails principal) {
        return support.noStoreOk(adminUserService.getPermissions(support.requireActor(principal)));
    }

    /** Returns a paginated list of users with optional search query and role filtering. */
    @Operation(summary = "List users", description = "Returns paginated list of users with search and role filtering")
    @ApiResponse(responseCode = "200", description = "Paginated users returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/users")
    public ResponseEntity<Page<AdminUserDto>> getUsers(
            @RequestParam(required = false) String query,
            @RequestParam(required = false) Role role,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return support.noStoreOk(adminUserService.getUsers(
                query, role, support.clampedPage(page, size, 50, Sort.by("id").descending())));
    }

    /** Handles HTTP GET {@code /users/{userId}/details} to inspect a user's security and financial state. */
    @Operation(summary = "Deep inspect user profile", description = "Returns complete security state, failed PIN attempts, and financial summary for a user the operator is allowed to manage")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User details returned"),
        @ApiResponse(responseCode = "403", description = "Target account outranks or equals the operator"),
        @ApiResponse(responseCode = "404", description = "User not found")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/users/{userId}/details")
    public ResponseEntity<AdminUserDetailDto> getUserDetails(
            @PathVariable Long userId,
            @AuthenticationPrincipal CustomUserDetails principal) {
        return support.noStoreOk(adminUserService.getUserDetails(userId, support.requireActor(principal)));
    }

    /** Provisions a new user account with assigned role and step-up PIN verification. */
    @Operation(summary = "Provision a new user account", description = "Creates a new user account with assigned role and credentials. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "User account created"),
        @ApiResponse(responseCode = "400", description = "Validation error or invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-create-user", windowSeconds = 300, message = "Too many user provisioning requests. Please try again in %d seconds.")
    @PostMapping("/users")
    public ResponseEntity<AdminUserDto> createUser(
            @RequestBody @Valid AdminUserCreateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        AdminUserDto created = adminUserService.createUser(request, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        log.info("Super admin userId={} provisioned userId={}", ctx.actor().getId(), created.id());
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    /** Updates an existing user's profile, role, status, password, or PIN. */
    @Operation(summary = "Update user account", description = "Modifies user details, role, status, password, or PIN. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User updated"),
        @ApiResponse(responseCode = "400", description = "Invalid payload or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-update-user", maxRequests = 15, windowSeconds = 300, message = "Too many user update requests. Please try again in %d seconds.")
    @PutMapping("/users/{userId}")
    public ResponseEntity<AdminUserDto> updateUser(
            @PathVariable Long userId, @RequestBody @Valid AdminUserUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(adminUserService.updateUser(userId, request, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    /** Permanently deletes a user account and cascades deletion after step-up PIN verification. */
    @Operation(summary = "Delete user account", description = "Permanently deletes a user and cascades deletion to child records. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User deleted"),
        @ApiResponse(responseCode = "400", description = "Missing or invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-delete-user", maxRequests = 5, windowSeconds = 300, message = "Too many admin account deletion attempts. Please try again in %d seconds.")
    @DeleteMapping("/users/{userId}")
    public ResponseEntity<Map<String, String>> deleteUser(
            @PathVariable Long userId,
            @RequestHeader(value = "X-Step-Up-Pin", required = false) String stepUpPin,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        if (stepUpPin == null || stepUpPin.isBlank()) {
            throw new BadRequestException("Step-up Security PIN is required for account deletion");
        }
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminUserService.deleteUser(userId, stepUpPin, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(Map.of("message", "User account and all associated data permanently deleted."));
    }

    /** Locks or unlocks a user account with mandatory audit logging. */
    @Operation(summary = "Update user account status", description = "Lock or unlock a user account, with mandatory audit logging")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Account status updated"),
        @ApiResponse(responseCode = "400", description = "Invalid status request or PIN"),
        @ApiResponse(responseCode = "403", description = "Insufficient administrative clearance")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @RateLimited(key = "admin-update-status", maxRequests = 20, windowSeconds = 300, message = "Too many account status changes. Please try again in %d seconds.")
    @PatchMapping("/users/{userId}/status")
    public ResponseEntity<AdminUserDto> updateUserStatus(
            @PathVariable Long userId, @RequestBody @Valid AdminUserStatusUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(adminUserService.updateUserStatus(userId, request, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    /** Elevates or demotes a user's RBAC role after step-up PIN verification. */
    @Operation(summary = "Update user role", description = "Elevate or demote a user role. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User role updated"),
        @ApiResponse(responseCode = "400", description = "Invalid role update or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-update-role", maxRequests = 5, windowSeconds = 300, message = "Too many role change attempts. Please try again in %d seconds.")
    @PostMapping("/users/{userId}/role")
    public ResponseEntity<AdminUserDto> updateUserRole(
            @PathVariable Long userId, @RequestBody @Valid AdminUserRoleUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(adminUserService.updateUserRole(userId, request, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    /**
     * Unlocks a user account locked due to consecutive failed Security PIN attempts. Throttled so
     * an operator cannot repeatedly clear a lockout to keep guessing another user's PIN.
     */
    @Operation(summary = "Reset failed Security PIN lockout", description = "Unlocks a user account locked due to consecutive wrong PIN attempts")
    @ApiResponse(responseCode = "200", description = "PIN lockout reset")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPPORT')")
    @RateLimited(key = "admin-reset-pin-lockout", maxRequests = 10, windowSeconds = 300, message = "Too many PIN lockout resets. Please try again in %d seconds.")
    @PostMapping("/users/{userId}/reset-pin-lockout")
    public ResponseEntity<Map<String, String>> resetPinLockout(
            @PathVariable Long userId,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminUserService.resetPinLockout(userId, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(Map.of("message", "User PIN lockout reset successfully"));
    }

    /** Administratively invalidates all active tokens and sessions for a target user. */
    @Operation(summary = "Revoke user sessions", description = "Administratively invalidate active tokens for a user")
    @ApiResponse(responseCode = "204", description = "User sessions revoked")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @RateLimited(key = "admin-revoke-sessions", maxRequests = 20, windowSeconds = 300, message = "Too many session revocations. Please try again in %d seconds.")
    @PostMapping("/users/{userId}/revoke-sessions")
    public ResponseEntity<Void> revokeSessions(
            @PathVariable Long userId,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminUserService.revokeUserSessions(userId, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return ResponseEntity.noContent().build();
    }
}
