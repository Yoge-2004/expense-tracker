package com.example.expensetracker.domain.notification.model;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumSet;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

import com.example.expensetracker.common.BaseEntity;
import com.example.expensetracker.domain.user.model.User;



/**
 * Which notification kinds a user has switched OFF. Everything is on by default, so a user with no row
 * receives everything.
 */
@Entity
@Table(name = "notification_preferences",
        uniqueConstraints = @UniqueConstraint(name = "uk_notification_pref_user", columnNames = "user_id"))
@Getter
@Setter
@NoArgsConstructor
public class NotificationPreference extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    /** Comma-separated {@link NotificationType} names that are switched off. */
    @Column(name = "disabled_types", length = 500)
    private String disabledTypes;

    public Set<NotificationType> disabledSet() {
        Set<NotificationType> result = EnumSet.noneOf(NotificationType.class);
        if (disabledTypes == null || disabledTypes.isBlank()) {
            return result;
        }
        Arrays.stream(disabledTypes.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .forEach(name -> {
                    try {
                        result.add(NotificationType.valueOf(name));
                    } catch (IllegalArgumentException _) {
                        // a type that no longer exists is simply ignored
                    }
                });
        return result;
    }

    /** Updates the disabled. */
    public void setDisabled(Collection<NotificationType> types) {
        if (types == null || types.isEmpty()) {
            this.disabledTypes = "";
            return;
        }
        this.disabledTypes = types.stream()
                .filter(Objects::nonNull)
                .map(Enum::name)
                .distinct()
                .sorted()
                .collect(Collectors.joining(","));
    }
}
