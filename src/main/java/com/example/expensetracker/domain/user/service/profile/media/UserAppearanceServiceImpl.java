package com.example.expensetracker.domain.user.service.profile.media;

import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

import com.example.expensetracker.domain.user.dto.profile.UserAppearanceDto;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.model.UserAppearance;
import com.example.expensetracker.domain.user.repository.UserAppearanceRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;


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
        this.userAppearanceRepository = Objects.requireNonNull(userAppearanceRepository, "userAppearanceRepository");
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository");
        this.requiresNewTx = new TransactionTemplate(Objects.requireNonNull(transactionManager, "transactionManager"));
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
        if (userId == null) {
            return DEFAULT_APPEARANCE;
        }
        return userAppearanceRepository.findByUserId(userId)
                .map(this::toDto)
                .orElse(DEFAULT_APPEARANCE);
    }

    @Override
    public UserAppearanceDto updateAppearance(Long userId, UserAppearanceDto dto) {
        if (userId == null) {
            throw new IllegalArgumentException("User ID cannot be null");
        }
        if (dto == null) {
            throw new IllegalArgumentException("Appearance payload cannot be null");
        }
        try {
            return upsertAppearanceInNewTx(userId, dto);
        } catch (DataIntegrityViolationException ex) {
            // Concurrent first-save race on uk_user_appearance_user: retry once against the committed row.
            log.debug("Retrying appearance upsert for userId={} after concurrent insert conflict: {}",
                    userId, LoggingUtils.sanitize(ex.getMessage()));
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
            if (dto.overlayOpacity() != null) appearance.setOverlayOpacity(sanitizeOpacity(dto.overlayOpacity()));
            if (dto.blurIntensity() != null) appearance.setBlurIntensity(sanitizeBlurIntensity(dto.blurIntensity()));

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

    private static final int MAX_DATA_URI_LENGTH = 5_000_000;
    private static final Set<String> ALLOWED_FONT_CHOICES =
            Set.of("grotesk", "fraunces", "mono", "system", "custom");
    private static final Set<String> ALLOWED_WALLPAPER_TYPES =
            Set.of("preset", "custom", "none");
    private static final Pattern SAFE_PRESET_ID =
            Pattern.compile("^[A-Za-z0-9_-]{1,50}$");
    private static final Pattern SAFE_FONT_FAMILY =
            Pattern.compile("^[A-Za-z0-9 _.-]{1,100}$");
    private static final Pattern SAFE_HEX_COLOR =
            Pattern.compile("^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$");
    private static final Pattern SAFE_RGB_COLOR =
            Pattern.compile("^rgba?\\(\\s*(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\s*,\\s*(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\s*,\\s*(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)(?:\\s*,\\s*(?:0|1|0?\\.\\d+|1\\.0+))?\\s*\\)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern SAFE_HTTP_URL =
            Pattern.compile("^https?://[^\\s\"'<>()\\\\;{}]{1,2048}$", Pattern.CASE_INSENSITIVE);
    private static final Pattern SAFE_IMAGE_DATA_URI =
            Pattern.compile("^data:image/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\\s]+$", Pattern.CASE_INSENSITIVE);
    private static final Pattern SAFE_FONT_DATA_URI =
            Pattern.compile("^(?:data:(?:font/[a-z0-9.+-]+|application/(?:font-[a-z0-9.+-]+|x-font-[a-z0-9.+-]+|vnd\\.ms-fontobject|octet-stream))?;base64,)?[A-Za-z0-9+/=\\s]+$", Pattern.CASE_INSENSITIVE);

    private static Double sanitizeOpacity(Double value) {
        if (!Double.isFinite(value) || value < 0.0 || value > 1.0) {
            throw new IllegalArgumentException("overlayOpacity must be between 0.0 and 1.0");
        }
        return value;
    }

    private static Integer sanitizeBlurIntensity(Integer value) {
        if (value < 0 || value > 100) {
            throw new IllegalArgumentException("blurIntensity must be between 0 and 100");
        }
        return value;
    }

    private static String sanitizeEnum(String raw, String field, Set<String> allowed) {
        String trimmed = raw.trim().toLowerCase(Locale.ROOT);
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
        if (trimmed.length() > MAX_DATA_URI_LENGTH) {
            throw new IllegalArgumentException("wallpaperUri exceeds maximum allowed size");
        }
        if (SAFE_HTTP_URL.matcher(trimmed).matches() || SAFE_IMAGE_DATA_URI.matcher(trimmed).matches()) {
            return trimmed;
        }
        throw new IllegalArgumentException("Unsupported or unsafe wallpaperUri");
    }

    private static String sanitizeFontData(String raw) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";
        if (trimmed.length() > MAX_DATA_URI_LENGTH) {
            throw new IllegalArgumentException("customFontData exceeds maximum allowed size");
        }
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
