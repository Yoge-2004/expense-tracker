package com.example.expensetracker.domain.user.service.profile.account;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.common.user.UserCleanupParticipant;
import com.example.expensetracker.domain.user.model.User;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/**
 * Unit tests for {@link UserCascadeDeletionServiceImpl} verifying deterministic
 * execution ordering, null safety, and failure propagation.
 */
class UserCascadeDeletionServiceImplTest {

    @Test
    void handlesNullAndEmptyParticipantListsSafely() {
        UserCascadeDeletionServiceImpl nullService = new UserCascadeDeletionServiceImpl(null);
        UserCascadeDeletionServiceImpl emptyService = new UserCascadeDeletionServiceImpl(List.of());

        assertDoesNotThrow(() -> nullService.cascadeDeleteUserData(1L, null));
        assertDoesNotThrow(() -> emptyService.cascadeDeleteUserData(1L, new User()));
    }

    @Test
    void executesParticipantsInAscendingOrderWithUserEmail() {
        UserCleanupParticipant late = mock(UserCleanupParticipant.class);
        UserCleanupParticipant first = mock(UserCleanupParticipant.class);
        UserCleanupParticipant middle = mock(UserCleanupParticipant.class);
        when(late.order()).thenReturn(30);
        when(first.order()).thenReturn(5);
        when(middle.order()).thenReturn(15);

        User user = new User();
        user.setEmail("alice@example.com");

        UserCascadeDeletionServiceImpl service =
                new UserCascadeDeletionServiceImpl(List.of(late, first, middle));
        service.cascadeDeleteUserData(99L, user);

        InOrder order = inOrder(first, middle, late);
        order.verify(first).cleanupForUser(99L, "alice@example.com");
        order.verify(middle).cleanupForUser(99L, "alice@example.com");
        order.verify(late).cleanupForUser(99L, "alice@example.com");
    }

    @Test
    void passesNullEmailWhenUserIsNullAndStopsOnParticipantFailure() {
        UserCleanupParticipant failing = mock(UserCleanupParticipant.class);
        UserCleanupParticipant after = mock(UserCleanupParticipant.class);
        when(failing.order()).thenReturn(1);
        when(after.order()).thenReturn(2);
        doThrow(new IllegalStateException("cleanup failed")).when(failing).cleanupForUser(7L, null);

        UserCascadeDeletionServiceImpl service =
                new UserCascadeDeletionServiceImpl(List.of(after, failing));

        assertThrows(IllegalStateException.class, () -> service.cascadeDeleteUserData(7L, null));
        verify(after, never()).cleanupForUser(7L, null);
    }
}
