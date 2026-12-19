package com.example.expensetracker.domain.user.service.profile;

import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import com.example.expensetracker.domain.user.dto.UserAppearanceDto;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.UserAppearance;
import com.example.expensetracker.domain.user.repository.UserAppearanceRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;


/**
 * Default {@link UserAppearanceService} implementation backed by {@link UserAppearanceRepository}.
 */
@Slf4j
@Service
public class UserAppearanceServiceImpl implements UserAppearanceService {

    private final UserAppearanceRepository userAppearanceRepository;
    private final UserRepository userRepository;
    private final TransactionTemplate requiresNewTx;

    public UserAppearanceServiceImpl(
            UserAppearanceRepository userAppearanceRepository,
            UserRepository userRepository,
            PlatformTransactionManager transactionManager) {
        this.userAppearanceRepository = userAppearanceRepository;
        this.userRepository = userRepository;
        this.requiresNewTx = new TransactionTemplate(transactionManager);
        this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    private static final UserAppearanceDto DEFAULT_APPEARANCE = new UserAppearanceDto(
            "grotesk",
            null,
            null,
            "default",
            "#C79A3E",
            "#A97F2E",
            "#A23E32",
            "#4C7A78",
            "rgba(23, 26, 20, 0.88)",
            "#171A14",
            "rgba(199, 154, 62, 0.35)",
            "preset",
            null,
            0.35,
            0
    );

    @Override
    @Transactional(readOnly = true)
    public UserAppearanceDto getAppearance(Long userId) {
        return userAppearanceRepository.findByUserId(userId)
                .map(this::toDto)
                .orElse(DEFAULT_APPEARANCE);
    }

    @Override
    public UserAppearanceDto updateAppearance(Long userId, UserAppearanceDto dto) {
        try {
            return upsertAppearanceInNewTx(userId, dto);
        } catch (DataIntegrityViolationException ex) {
            // Concurrent first-save race on uk_user_appearance_user: retry once against the committed row.
            log.debug("Retrying appearance upsert for userId={} after concurrent insert conflict: {}",
                    userId, ex.getMessage());
            return upsertAppearanceInNewTx(userId, dto);
        }
    }

    private UserAppearanceDto upsertAppearanceInNewTx(Long userId, UserAppearanceDto dto) {
        UserAppearanceDto savedDto = requiresNewTx.execute(_ -> {
            User user = userRepository.findById(userId)
                    .orElseThrow(() -> new IllegalArgumentException("User not found with id: " + userId));

            UserAppearance appearance = userAppearanceRepository.findByUserId(userId)
                    .orElseGet(() -> {
                        UserAppearance newApp = new UserAppearance();
                        newApp.setUser(user);
                        return newApp;
                    });

            if (dto.fontChoice() != null) appearance.setFontChoice(sanitizeEnum(dto.fontChoice(), "fontChoice", ALLOWED_FONT_CHOICES));
            if (dto.customFontFamily() != null) appearance.setCustomFontFamily(sanitizeFontFamily(dto.customFontFamily()));
            if (dto.customFontData() != null) appearance.setCustomFontData(sanitizeFontData(dto.customFontData()));
            if (dto.presetId() != null) appearance.setPresetId(sanitizePresetId(dto.presetId()));
            if (dto.primaryColor() != null) appearance.setPrimaryColor(sanitizeColor(dto.primaryColor(), "primaryColor"));
            if (dto.primaryGradientEnd() != null) appearance.setPrimaryGradientEnd(sanitizeColor(dto.primaryGradientEnd(), "primaryGradientEnd"));
            if (dto.accentColor() != null) appearance.setAccentColor(sanitizeColor(dto.accentColor(), "accentColor"));
            if (dto.highlightColor() != null) appearance.setHighlightColor(sanitizeColor(dto.highlightColor(), "highlightColor"));
            if (dto.cardSurface() != null) appearance.setCardSurface(sanitizeColor(dto.cardSurface(), "cardSurface"));
            if (dto.surface() != null) appearance.setSurface(sanitizeColor(dto.surface(), "surface"));
            if (dto.borderAccent() != null) appearance.setBorderAccent(sanitizeColor(dto.borderAccent(), "borderAccent"));
            if (dto.wallpaperType() != null) appearance.setWallpaperType(sanitizeEnum(dto.wallpaperType(), "wallpaperType", ALLOWED_WALLPAPER_TYPES));
            if (dto.wallpaperUri() != null) appearance.setWallpaperUri(sanitizeWallpaperUri(dto.wallpaperUri()));
            if (dto.overlayOpacity() != null) appearance.setOverlayOpacity(dto.overlayOpacity());
            if (dto.blurIntensity() != null) appearance.setBlurIntensity(dto.blurIntensity());

            UserAppearance saved = userAppearanceRepository.saveAndFlush(appearance);
            log.info("Updated user appearance preferences for userId={}: font={}, preset={}, primary={}",
                    userId, saved.getFontChoice(), saved.getPresetId(), saved.getPrimaryColor());
            return toDto(saved);
        });
        if (savedDto == null) {
            throw new IllegalStateException("Appearance update returned no result for userId=" + userId);
        }
        return savedDto;
    }

    private static final java.util.Set<String> ALLOWED_FONT_CHOICES =
            java.util.Set.of("grotesk", "fraunces", "mono", "system", "custom");
    private static final java.util.Set<String> ALLOWED_WALLPAPER_TYPES =
            java.util.Set.of("preset", "custom", "none");
    private static final java.util.regex.Pattern SAFE_PRESET_ID =
            java.util.regex.Pattern.compile("^[A-Za-z0-9_-]{1,50}$");
    private static final java.util.regex.Pattern SAFE_FONT_FAMILY =
            java.util.regex.Pattern.compile("^[A-Za-z0-9 _.-]{1,100}$");
    private static final java.util.regex.Pattern SAFE_HEX_COLOR =
            java.util.regex.Pattern.compile("^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$");
    private static final java.util.regex.Pattern SAFE_RGB_COLOR =
            java.util.regex.Pattern.compile("^rgba?\\(\\s*(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\s*,\\s*(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\s*,\\s*(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)(?:\\s*,\\s*(?:0|1|0?\\.\\d+|1\\.0+))?\\s*\\)$", java.util.regex.Pattern.CASE_INSENSITIVE);
    private static final java.util.regex.Pattern SAFE_HTTP_URL =
            java.util.regex.Pattern.compile("^https?://[^\\s\"'<>()\\\\;{}]{1,2048}$", java.util.regex.Pattern.CASE_INSENSITIVE);
    private static final java.util.regex.Pattern SAFE_IMAGE_DATA_URI =
            java.util.regex.Pattern.compile("^data:image/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\\s]+$", java.util.regex.Pattern.CASE_INSENSITIVE);
    private static final java.util.regex.Pattern SAFE_FONT_DATA_URI =
            java.util.regex.Pattern.compile("^(?:data:(?:font/[a-z0-9.+-]+|application/(?:font-[a-z0-9.+-]+|x-font-[a-z0-9.+-]+|vnd\\.ms-fontobject|octet-stream|font-sfnt))?;base64,)?[A-Za-z0-9+/=\\s]+$", java.util.regex.Pattern.CASE_INSENSITIVE);

    private static String sanitizeEnum(String raw, String field, java.util.Set<String> allowed) {
        String trimmed = raw.trim().toLowerCase(java.util.Locale.ROOT);
        if (trimmed.isEmpty()) return null;
        if (!allowed.contains(trimmed)) {
            throw new IllegalArgumentException("Invalid " + field + " value");
        }
        return trimmed;
    }

    private static String sanitizePresetId(String raw) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "default";
        if (!SAFE_PRESET_ID.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("Invalid presetId value");
        }
        return trimmed;
    }

    private static String sanitizeFontFamily(String raw) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";
        if (!SAFE_FONT_FAMILY.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("Invalid customFontFamily value");
        }
        return trimmed;
    }

    private static String sanitizeColor(String raw, String field) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";
        if (!SAFE_HEX_COLOR.matcher(trimmed).matches() && !SAFE_RGB_COLOR.matcher(trimmed).matches()) {
            throw new IllegalArgumentException("Invalid color value for " + field);
        }
        return trimmed;
    }

    private static String sanitizeWallpaperUri(String raw) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";
        if (SAFE_HTTP_URL.matcher(trimmed).matches() || SAFE_IMAGE_DATA_URI.matcher(trimmed).matches()) {
            return trimmed;
        }
        throw new IllegalArgumentException("Unsupported or unsafe wallpaperUri");
    }

    private static String sanitizeFontData(String raw) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";
        if (SAFE_HTTP_URL.matcher(trimmed).matches() || SAFE_FONT_DATA_URI.matcher(trimmed).matches()) {
            return trimmed;
        }
        throw new IllegalArgumentException("Unsupported or unsafe customFontData");
    }

    private UserAppearanceDto toDto(UserAppearance entity) {
        return new UserAppearanceDto(
                entity.getFontChoice() != null ? entity.getFontChoice() : "grotesk",
                entity.getCustomFontFamily(),
                entity.getCustomFontData(),
                entity.getPresetId() != null ? entity.getPresetId() : "default",
                entity.getPrimaryColor() != null ? entity.getPrimaryColor() : "#C79A3E",
                entity.getPrimaryGradientEnd() != null ? entity.getPrimaryGradientEnd() : "#A97F2E",
                entity.getAccentColor() != null ? entity.getAccentColor() : "#A23E32",
                entity.getHighlightColor() != null ? entity.getHighlightColor() : "#4C7A78",
                entity.getCardSurface() != null ? entity.getCardSurface() : "rgba(23, 26, 20, 0.88)",
                entity.getSurface() != null ? entity.getSurface() : "#171A14",
                entity.getBorderAccent() != null ? entity.getBorderAccent() : "rgba(199, 154, 62, 0.35)",
                entity.getWallpaperType() != null ? entity.getWallpaperType() : "preset",
                entity.getWallpaperUri(),
                entity.getOverlayOpacity() != null ? entity.getOverlayOpacity() : 0.35,
                entity.getBlurIntensity() != null ? entity.getBlurIntensity() : 0
        );
    }
}
