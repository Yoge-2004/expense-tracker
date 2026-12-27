package com.example.expensetracker.domain.user.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.user.dto.profile.UserAppearanceDto;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.UserAppearance;
import com.example.expensetracker.domain.user.repository.UserAppearanceRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.service.profile.media.UserAppearanceServiceImpl;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.SimpleTransactionStatus;

class UserAppearanceServiceImplTest {

    @Test
    void updateAppearanceRetriesOnceAfterConcurrentInsertConflict() {
        UserAppearanceRepository appearanceRepo = mock(UserAppearanceRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        PlatformTransactionManager txManager = mock(PlatformTransactionManager.class);
        TransactionStatus status = new SimpleTransactionStatus();
        when(txManager.getTransaction(any(TransactionDefinition.class))).thenReturn(status);

        User user = new User();
        user.setId(3L);
        UserAppearance existing = new UserAppearance();
        existing.setUser(user);

        when(userRepo.findById(3L)).thenReturn(Optional.of(user));
        when(appearanceRepo.findByUserId(3L))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(existing));
        when(appearanceRepo.saveAndFlush(any(UserAppearance.class)))
                .thenThrow(new DataIntegrityViolationException("uk_user_appearance_user"))
                .thenAnswer(inv -> inv.getArgument(0));

        UserAppearanceServiceImpl service = new UserAppearanceServiceImpl(appearanceRepo, userRepo, txManager);
        UserAppearanceDto dto = new UserAppearanceDto(
                "fraunces", null, null, "siena_dark",
                "#4b9aab", "#7fa86d", "#d67b63", "#d4ae6d",
                null, "#0f1619", null, "none", "", 0.34, 2);

        UserAppearanceDto saved = service.updateAppearance(3L, dto);

        assertEquals("siena_dark", saved.presetId());
        assertEquals("fraunces", saved.fontChoice());
        verify(appearanceRepo, times(2)).saveAndFlush(any(UserAppearance.class));
    }
}
