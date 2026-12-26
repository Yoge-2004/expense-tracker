package com.example.expensetracker.domain.user.security;

import lombok.Getter;
import org.jspecify.annotations.NonNull;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import java.time.Instant;
import java.util.Collection;
import java.util.List;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.security.jwt.RevocableUserDetails;

/**
 * Spring Security {@link org.springframework.security.core.userdetails.UserDetails}
 * implementation wrapping a {@link User} entity.
 *
 * <p>This class acts as the bridge between the application's {@link User} domain model
 * and Spring Security's authentication mechanism. It is constructed by
 * {@link CustomUserDetailsService} and consumed by the security framework during
 * authentication and authorisation checks.</p>
 *
 * <p>Account status flags ({@code enabled}, {@code accountNonLocked}) are derived
 * directly from the underlying {@link User} entity. Authorities are populated from
 * the user's assigned {@link Role}.</p>
 *
 * @author Yogeshwaran
 * @version 1.0
 * @see CustomUserDetailsService
 * @see User
 */
@Getter
public class CustomUserDetails implements RevocableUserDetails {

    /**
     * Serial version UID required because {@link org.springframework.security.core.userdetails.UserDetails}
     * extends {@link java.io.Serializable}. This application uses stateless JWT authentication, so
     * {@code CustomUserDetails} instances are never actually serialised; this field satisfies the
     * compiler contract.
     */
    @java.io.Serial
    private static final long serialVersionUID = 1L;

    /**
     * The underlying domain user entity.
     * Marked {@code transient} because {@link User} is not {@link java.io.Serializable}.
     * In a stateless JWT application this object is never serialised to a session store.
     */
    private final transient User user;

    /**
     * Constructs a {@code CustomUserDetails} instance wrapping the given {@link User}.
     *
     * @param user the authenticated domain user; must not be {@code null}
     */
    public CustomUserDetails(User user) {
        this.user = user;
    }

    /**
     * Returns the persistent identifier of the wrapped domain user.
     *
     * @return the user ID, or {@code null} if {@link #user} is {@code null}
     */
    @Override
    public Long getUserId() {
        return user != null ? user.getId() : null;
    }

    /**
     * Returns the session revocation timestamp from the wrapped domain user.
     *
     * @return the cut-off instant before which JWTs are considered revoked, or {@code null}
     */
    @Override
    public Instant getTokensValidAfter() {
        return user != null ? user.getTokensValidAfter() : null;
    }

    /**
     * Returns the granted authorities for this user based on their {@link Role}.
     *
     * @return an unmodifiable collection containing the user's role authority
     */
    @Override
    public @NonNull Collection<? extends GrantedAuthority> getAuthorities() {
        Role role = user != null ? user.getRole() : Role.ROLE_USER;
        if (role == null) {
            role = Role.ROLE_USER;
        }
        return List.of(new SimpleGrantedAuthority(role.name()));
    }

    /**
     * Returns the BCrypt-encoded password stored for this user.
     *
     * @return the encoded password string
     */
    @Override
    public String getPassword() {
        return user.getPassword();
    }

    /**
     * Returns the username used to authenticate this user.
     *
     * <p>In this application, the email address serves as the unique login
     * identifier and is therefore returned as the username.</p>
     *
     * @return the user's email address
     */
    @Override
    public @NonNull String getUsername() {
        return user.getEmail();
    }

    /**
     * Indicates whether the user's account has not expired.
     *
     * <p>Account expiry is not currently modelled; this always returns {@code true}.</p>
     *
     * @return {@code true} always
     */
    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    /**
     * Indicates whether the user's account is not locked.
     *
     * <p>Derived from the {@code accountLocked} flag on the {@link User} entity.
     * Returns {@code true} when the account is <em>not</em> locked (i.e., access is permitted).</p>
     *
     * @return {@code true} if the account is not locked; {@code false} if it is locked
     */
    @Override
    public boolean isAccountNonLocked() {
        return !user.isAccountLocked();
    }

    /**
     * Indicates whether the user's credentials (password) have not expired.
     *
     * <p>Credential expiry is not currently modelled; this always returns {@code true}.</p>
     *
     * @return {@code true} always
     */
    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    /**
     * Indicates whether the user account is enabled and allowed to authenticate.
     *
     * <p>Derived from the {@code enabled} flag on the {@link User} entity.
     * New accounts are enabled by default upon registration.</p>
     *
     * @return {@code true} if the account is enabled; {@code false} if it is disabled
     */
    @Override
    public boolean isEnabled() {
        return user.isEnabled();
    }
}
