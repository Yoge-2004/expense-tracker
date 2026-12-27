package com.example.expensetracker.domain.user.service.profile.media;

import com.example.expensetracker.domain.user.dto.profile.UserAppearanceDto;


/**
 * Service contract for reading and updating per-user theme and appearance preferences.
 */
public interface UserAppearanceService {
    UserAppearanceDto getAppearance(Long userId);
    UserAppearanceDto updateAppearance(Long userId, UserAppearanceDto dto);
}
