package com.example.expensetracker.domain.user.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.Optional;

import com.example.expensetracker.common.SearchPatterns;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;



/**
 * Spring Data JPA repository for {@link User} entities.
 *
 * <p>Extends {@link JpaRepository} to provide standard CRUD operations
 * alongside custom query methods for user lookup by email address —
 * which is the primary identifier used during authentication and
 * password reset flows.</p>
 *
 * @author Yogeshwaran
 * @version 1.0
 * @see User
 */
public interface UserRepository extends JpaRepository<User, Long> {

    /**
     * Loads a user and takes a database row lock until the surrounding transaction ends.
     *
     * <p>Security PIN verification counts failures with a read-modify-write on the user row. Without the lock,
     * a burst of concurrent wrong guesses all read the same attempt count and each writes back the same
     * incremented value, so the lockout counter barely moves while every guess is still checked. With it,
     * concurrent verifications for one user run one after another and see each other's failures.</p>
     *
     * @param id the user's id
     * @return the user, or empty when none exists
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") Long id);

    /**
     * Retrieves a user by their unique email address.
     *
     * @param email the email address to search for (case-sensitive)
     * @return an {@link Optional} containing the matching {@link User},
     *         or {@link Optional#empty()} if no user exists with that email
     */
    Optional<User> findByEmail(String email);

    /**
     * Checks whether a user with the given email address already exists in the database.
     *
     * @param email the email address to check (case-sensitive)
     * @return {@code true} if a user with this email already exists;
     *         {@code false} otherwise
     */
    boolean existsByEmail(String email);

    /**
     * Retrieves a user by their email address (case-insensitive).
     */
    Optional<User> findByEmailIgnoreCase(String email);

    /**
     * Retrieves a user by their username/name (case-insensitive).
     */
    Optional<User> findByNameIgnoreCase(String name);

    /**
     * Checks whether a user with the given email address already exists (case-insensitive).
     */
    boolean existsByEmailIgnoreCase(String email);

    /**
     * Checks whether a user with the given name/username exists in the database (case-insensitive).
     *
     * @param name the username to check
     * @return {@code true} if an entry exists; {@code false} otherwise
     */
    boolean existsByNameIgnoreCase(String name);

    /**
     * Retrieves a user by their unique login handle.
     */
    Optional<User> findByUsername(String username);

    /**
     * Retrieves a user by their unique login handle (case-insensitive).
     */
    Optional<User> findByUsernameIgnoreCase(String username);

    /**
     * Checks whether a user with the given username already exists (case-insensitive).
     */
    boolean existsByUsernameIgnoreCase(String username);

    /**
     * Paginated search for users across name, email, and username with optional role filter.
     */
    /**
     * Admin search. Parameters are never null (see {@link SearchPatterns}): {@code hasQuery} / {@code hasRole}
     * say whether a filter applies, {@code pattern} is always a real LIKE pattern and {@code role} always a real
     * value (ignored when {@code hasRole} is false).
     */
    @Query("""
            SELECT u FROM User u WHERE \
            (:hasQuery = false OR LOWER(u.name) LIKE :pattern ESCAPE '\\' \
            OR LOWER(u.email) LIKE :pattern ESCAPE '\\' \
            OR LOWER(u.username) LIKE :pattern ESCAPE '\\') \
            AND (:hasRole = false OR u.role = :role) \
            ORDER BY u.id DESC""")
    Page<User> searchUsersFiltered(@Param("hasQuery") boolean hasQuery, @Param("pattern") String pattern,
                                   @Param("hasRole") boolean hasRole, @Param("role") Role role, Pageable pageable);

    default Page<User> searchUsers(String query, Role role, Pageable pageable) {
        return searchUsersFiltered(SearchPatterns.hasText(query), SearchPatterns.contains(query),
                role != null, role != null ? role : Role.ROLE_USER, pageable);
    }

    long countByRole(Role role);

    long countByRoleAndEnabledTrueAndAccountLockedFalse(Role role);

    long countByAccountLocked(boolean accountLocked);
}
