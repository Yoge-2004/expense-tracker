package com.example.expensetracker.domain.user.service;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.media.UserAvatarService;
import com.example.expensetracker.domain.user.service.profile.media.UserAvatarServiceImpl;
import com.example.expensetracker.domain.user.service.profile.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class UserAvatarServiceTest {

    private static final Instant FIXED_INSTANT = Instant.parse("2026-12-20T16:00:00Z");
    private static final Clock FIXED_CLOCK = Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC);

    @TempDir
    Path tempAvatarDir;

    @Mock
    private UserService userService;

    private UserAvatarServiceImpl userAvatarService;

    @BeforeEach
    void setUp() {
        userAvatarService = new UserAvatarServiceImpl(userService, tempAvatarDir, FIXED_CLOCK);
    }

    @Test
    void storeAvatarRejectsEmptyFile() {
        MockMultipartFile emptyFile = new MockMultipartFile("file", "empty.png", "image/png", new byte[0]);
        assertThatThrownBy(() -> userAvatarService.storeAvatar(1L, emptyFile))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Avatar file must not be empty");
    }

    @Test
    void storeAvatarRejectsNullOrNonPositiveUserId() {
        MockMultipartFile file = new MockMultipartFile("file", "a.jpg", "image/jpeg", new byte[]{1, 2, 3});
        assertThatThrownBy(() -> userAvatarService.storeAvatar(null, file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("positive");
        assertThatThrownBy(() -> userAvatarService.storeAvatar(0L, file))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> userAvatarService.getAvatar(-5L))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> userAvatarService.deleteAvatar(null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void storeAvatarRejectsOversizedFile() {
        byte[] largeBytes = new byte[6 * 1024 * 1024]; // 6MB
        MockMultipartFile file = new MockMultipartFile("file", "large.png", "image/png", largeBytes);
        assertThatThrownBy(() -> userAvatarService.storeAvatar(1L, file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Avatar file size must not exceed 5MB");
    }

    @Test
    void storeAvatarRejectsNonImageAndCorruptedJpegFile() {
        MockMultipartFile nonImage = new MockMultipartFile("file", "test.pdf", "application/pdf", new byte[]{1, 2, 3});
        assertThatThrownBy(() -> userAvatarService.storeAvatar(1L, nonImage))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("valid JPEG, PNG, or GIF image");

        byte[] truncatedJpeg = new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0x00, 0x10};
        MockMultipartFile corrupt = new MockMultipartFile("file", "corrupt.jpg", "image/jpeg", truncatedJpeg);
        assertThatThrownBy(() -> userAvatarService.storeAvatar(1L, corrupt))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void storeAvatarCompressesJpegAndPreservesTransparentPngWithExtensionCleanup() throws Exception {
        byte[] jpegBytes = createImageBytes(300, 300, BufferedImage.TYPE_INT_RGB, "jpg");
        MockMultipartFile jpegFile = new MockMultipartFile("file", "avatar.jpg", "image/jpeg", jpegBytes);

        String jpegUrl = userAvatarService.storeAvatar(999L, jpegFile);

        assertThat(jpegUrl).isEqualTo("/api/users/999/avatar?v=" + FIXED_INSTANT.toEpochMilli());
        verify(userService).updateProfilePicture(eq(999L), eq(jpegUrl));
        assertThat(Files.exists(tempAvatarDir.resolve("user_999.jpg"))).isTrue();

        Optional<UserAvatarService.AvatarContent> content = userAvatarService.getAvatar(999L);
        assertThat(content).isPresent();
        assertThat(content.get().contentType()).isEqualTo("image/jpeg");
        assertThat(content.get().data()).isNotEmpty();

        // Replace with transparent PNG and verify old .jpg is cleaned up
        byte[] pngBytes = createImageBytes(120, 120, BufferedImage.TYPE_INT_ARGB, "png");
        MockMultipartFile pngFile = new MockMultipartFile("file", "avatar.png", "image/png", pngBytes);
        userAvatarService.storeAvatar(999L, pngFile);

        assertThat(Files.exists(tempAvatarDir.resolve("user_999.png"))).isTrue();
        assertThat(Files.exists(tempAvatarDir.resolve("user_999.jpg"))).isFalse();
        Optional<UserAvatarService.AvatarContent> pngContent = userAvatarService.getAvatar(999L);
        assertThat(pngContent).isPresent();
        assertThat(pngContent.get().contentType()).isEqualTo("image/png");

        // Clean up
        userAvatarService.deleteAvatar(999L);
        verify(userService).updateProfilePicture(999L, null);
        assertThat(Files.exists(tempAvatarDir.resolve("user_999.png"))).isFalse();
        assertThat(Files.exists(tempAvatarDir.resolve("user_999.meta"))).isFalse();
    }

    @Test
    void getAvatarResolvesSafeExternalOAuthUrl() {
        User user = new User();
        user.setId(888L);
        user.setProfilePictureUrl("https://lh3.googleusercontent.com/a/test-pic");
        when(userService.findById(888L)).thenReturn(Optional.of(user));

        Optional<UserAvatarService.AvatarContent> content = userAvatarService.getAvatar(888L);
        assertThat(content).isPresent();
        assertThat(content.get().isRedirect()).isTrue();
        assertThat(content.get().redirectUrl()).isEqualTo("https://lh3.googleusercontent.com/a/test-pic");
    }

    @Test
    void getAvatarBlocksUntrustedAndCraftedExternalUrls() {
        for (String maliciousUrl : new String[] {
                "https://malicious-site.com/exploit.jpg",
                "https://lh3.googleusercontent.com@evil.com/pic.jpg",
                "https://lh3.googleusercontent.com:8443/a/pic.jpg",
                "https://lh3.googleusercontent.com/a/pic\r\nSet-Cookie: pwn=1",
                "http://lh3.googleusercontent.com/a/pic.jpg"
        }) {
            User user = new User();
            user.setId(777L);
            user.setProfilePictureUrl(maliciousUrl);
            when(userService.findById(777L)).thenReturn(Optional.of(user));

            assertThat(userAvatarService.getAvatar(777L))
                    .as("Expected URL to be blocked: %s", maliciousUrl)
                    .isEmpty();
        }
    }

    private static byte[] createImageBytes(int width, int height, int imageType, String format) throws Exception {
        BufferedImage img = new BufferedImage(width, height, imageType);
        Graphics2D g = img.createGraphics();
        g.setColor(imageType == BufferedImage.TYPE_INT_ARGB ? new Color(255, 0, 0, 128) : Color.RED);
        g.fillRect(0, 0, width, height);
        g.dispose();

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, format, baos);
        return baos.toByteArray();
    }
}
