package com.example.expensetracker.domain.user.service.profile;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.FileStorageException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.IIOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * Production implementation of {@link UserAvatarService} handling avatar
 * disk I/O, resizing, bilinear filtering, and JPEG/PNG compression.
 */
@Slf4j
@Service
public class UserAvatarServiceImpl implements UserAvatarService {

    private static final long MAX_UPLOAD_BYTES = 5L * 1024 * 1024;
    private static final long MAX_META_BYTES = 128L;
    private static final long MAX_IMAGE_PIXELS = 16_777_216L;
    private static final int MAX_IMAGE_DIMENSION = 8_192;
    private static final int AVATAR_DIMENSION = 256;
    private static final List<String> AVATAR_EXTENSIONS = List.of(".jpg", ".png", ".webp", ".gif", ".img");
    private static final Set<String> ALLOWED_EXTERNAL_HOSTS = Set.of(
            "lh3.googleusercontent.com",
            "avatars.githubusercontent.com",
            "secure.gravatar.com",
            "www.gravatar.com"
    );

    private final UserProfileService userService;
    private final Path avatarDir;
    private final Clock clock;

    @Autowired
    public UserAvatarServiceImpl(UserProfileService userService, ObjectProvider<Clock> clockProvider) {
        this(userService, resolveDefaultAvatarDir(),
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public UserAvatarServiceImpl(UserProfileService userService) {
        this(userService, resolveDefaultAvatarDir(), Clock.systemUTC());
    }

    public UserAvatarServiceImpl(UserProfileService userService, Path avatarDir, Clock clock) {
        this.userService = userService;
        this.avatarDir = avatarDir != null ? avatarDir.toAbsolutePath().normalize() : resolveDefaultAvatarDir();
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    private static Path resolveDefaultAvatarDir() {
        String dataDir = System.getenv("DATA_DIR");
        if (dataDir != null && !dataDir.isBlank()) {
            return Path.of(dataDir, "avatars").toAbsolutePath().normalize();
        }
        return Path.of(System.getProperty("user.home"), ".expensetracker", "avatars").toAbsolutePath().normalize();
    }

    @Override
    public String storeAvatar(Long userId, MultipartFile file) {
        validateUserId(userId);
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Avatar file must not be empty");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            throw new IllegalArgumentException("Avatar file size must not exceed 5MB");
        }

        try {
            byte[] rawBytes = readBoundedBytes(file);
            EncodedAvatar encodedAvatar = encodeAvatar(rawBytes);
            Files.createDirectories(avatarDir);

            Path targetFile = avatarDir.resolve("user_" + userId + encodedAvatar.extension());
            Path metaFile = avatarDir.resolve("user_" + userId + ".meta");
            writeAtomically(targetFile, encodedAvatar.bytes(), "avatar-");
            writeAtomically(metaFile, encodedAvatar.contentType().getBytes(StandardCharsets.UTF_8), "avatar-meta-");

            for (String oldExt : AVATAR_EXTENSIONS) {
                if (!oldExt.equals(encodedAvatar.extension())) {
                    Files.deleteIfExists(avatarDir.resolve("user_" + userId + oldExt));
                }
            }
            String avatarUrl = "/api/users/" + userId + "/avatar?v=" + Instant.now(clock).toEpochMilli();
            userService.updateProfilePicture(userId, avatarUrl);
            return avatarUrl;
        } catch (IOException e) {
            log.error("Failed to store avatar file for userId={}: {}", userId, e.getMessage(), e);
            throw new FileStorageException("Could not store avatar image", e);
        }
    }

    @Override
    public Optional<AvatarContent> getAvatar(Long userId) {
        validateUserId(userId);

        for (String ext : AVATAR_EXTENSIONS) {
            Path file = avatarDir.resolve("user_" + userId + ext);
            if (Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
                try {
                    if (Files.size(file) > MAX_UPLOAD_BYTES) {
                        log.warn("Skipped oversized avatar file for userId={}", userId);
                        continue;
                    }
                    byte[] data = Files.readAllBytes(file);
                    Path metaFile = avatarDir.resolve("user_" + userId + ".meta");
                    String contentType = contentTypeForExtension(ext);
                    if (Files.isRegularFile(metaFile, LinkOption.NOFOLLOW_LINKS)
                            && Files.size(metaFile) <= MAX_META_BYTES) {
                        String savedType = Files.readString(metaFile, StandardCharsets.UTF_8)
                                .trim().toLowerCase(Locale.ROOT);
                        if (savedType.equals("image/jpeg") || savedType.equals("image/png")) {
                            contentType = savedType;
                        }
                    }
                    if (!contentType.equals(contentTypeForExtension(ext))) continue;
                    return Optional.of(new AvatarContent(data, contentType, null));
                } catch (IOException ex) {
                    log.warn("Could not read avatar file {} for userId={}: {}", file, userId, ex.getMessage());
                }
            }
        }

        User user = userService.findById(userId).orElse(null);
        if (user != null && user.getProfilePictureUrl() != null && !user.getProfilePictureUrl().isBlank()
                && !user.getProfilePictureUrl().contains("/avatar")) {
            String profileUrl = user.getProfilePictureUrl().trim();
            if (isSafeExternalAvatarUrl(profileUrl)) {
                return Optional.of(new AvatarContent(null, null, profileUrl));
            }
            log.warn("Blocked untrusted external avatar redirect for userId={}: {}",
                    userId, LoggingUtils.sanitize(profileUrl));
        }

        return Optional.empty();
    }

    @Override
    public void deleteAvatar(Long userId) {
        validateUserId(userId);
        for (String ext : AVATAR_EXTENSIONS) {
            deleteQuietly(avatarDir.resolve("user_" + userId + ext), ext, userId);
        }
        deleteQuietly(avatarDir.resolve("user_" + userId + ".meta"), ".meta", userId);
        userService.updateProfilePicture(userId, null);
    }

    private void deleteQuietly(Path path, String ext, Long userId) {
        try {
            Files.deleteIfExists(path);
        } catch (Exception ex) {
            log.debug("Notice while purging avatar file extension {} during deletion for userId={}: {}",
                    ext, userId, ex.getMessage());
        }
    }

    private void writeAtomically(Path targetFile, byte[] content, String prefix) throws IOException {
        Path temporaryFile = Files.createTempFile(avatarDir, prefix, ".tmp");
        try {
            Files.write(temporaryFile, content);
            try {
                Files.move(temporaryFile, targetFile, StandardCopyOption.ATOMIC_MOVE,
                        StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException _) {
                Files.move(temporaryFile, targetFile, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            Files.deleteIfExists(temporaryFile);
        }
    }

    private static byte[] readBoundedBytes(MultipartFile file) throws IOException {
        int limit = (int) MAX_UPLOAD_BYTES;
        try (InputStream in = file.getInputStream()) {
            byte[] data = in.readNBytes(limit + 1);
            if (data.length > limit) {
                throw new IllegalArgumentException("Avatar file size must not exceed 5MB");
            }
            return data;
        }
    }

    private static void validateUserId(Long userId) {
        if (userId == null || userId <= 0) {
            throw new IllegalArgumentException("User id must be a positive number");
        }
    }

    static boolean isSafeExternalAvatarUrl(String profileUrl) {
        if (profileUrl == null || profileUrl.isBlank()) {
            return false;
        }
        for (int i = 0; i < profileUrl.length(); i++) {
            char ch = profileUrl.charAt(i);
            if (ch <= 0x1F || ch == 0x7F || Character.isWhitespace(ch)) {
                return false;
            }
        }
        try {
            URI uri = URI.create(profileUrl);
            if (!"https".equalsIgnoreCase(uri.getScheme())) {
                return false;
            }
            if (uri.getUserInfo() != null || uri.getPort() != -1) {
                return false;
            }
            String host = uri.getHost();
            if (host == null || !ALLOWED_EXTERNAL_HOSTS.contains(host.toLowerCase(Locale.ROOT))) {
                return false;
            }
            String path = uri.getRawPath();
            return path != null && path.startsWith("/");
        } catch (IllegalArgumentException _) {
            return false;
        }
    }

    private EncodedAvatar encodeAvatar(byte[] rawBytes) throws IOException {
        if (rawBytes.length == 0) throw new IllegalArgumentException("Avatar file must not be empty");
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(rawBytes))) {
            if (input == null) throw new IllegalArgumentException("Avatar must be a valid JPEG, PNG, or GIF image");
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw new IllegalArgumentException("Avatar must be a valid JPEG, PNG, or GIF image");
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!List.of("jpeg", "jpg", "png", "gif").contains(format)) {
                    throw new IllegalArgumentException("Only JPEG, PNG, and GIF avatars are supported");
                }
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width <= 0 || height <= 0 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION
                        || (long) width * height > MAX_IMAGE_PIXELS) {
                    throw new IllegalArgumentException("Avatar dimensions exceed the supported limit");
                }
                BufferedImage original = reader.read(0);
                if (original == null) throw new IllegalArgumentException("Avatar image could not be decoded");
                boolean keepAlpha = format.equals("png") && original.getColorModel().hasAlpha();
                int targetWidth = Math.min(width, AVATAR_DIMENSION);
                int targetHeight = Math.min(height, AVATAR_DIMENSION);
                if (width > height) targetHeight = Math.max(1, (int) Math.round((double) height * targetWidth / width));
                else targetWidth = Math.max(1, (int) Math.round((double) width * targetHeight / height));

                int imageType = keepAlpha ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
                BufferedImage resized = new BufferedImage(targetWidth, targetHeight, imageType);
                Graphics2D graphics = resized.createGraphics();
                try {
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION,
                            RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
                    graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                    if (!keepAlpha) {
                        graphics.setColor(Color.WHITE);
                        graphics.fillRect(0, 0, targetWidth, targetHeight);
                    }
                    graphics.drawImage(original, 0, 0, targetWidth, targetHeight, null);
                } finally {
                    graphics.dispose();
                }
                String outputFormat = keepAlpha ? "png" : "jpg";
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                if (keepAlpha) {
                    ImageIO.write(resized, outputFormat, output);
                } else {
                    Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName(outputFormat);
                    if (!writers.hasNext()) throw new IOException("No JPEG encoder is available");
                    ImageWriter writer = writers.next();
                    try (ImageOutputStream imageOutput = ImageIO.createImageOutputStream(output)) {
                        writer.setOutput(imageOutput);
                        ImageWriteParam parameters = writer.getDefaultWriteParam();
                        if (parameters.canWriteCompressed()) {
                            parameters.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                            parameters.setCompressionQuality(0.82f);
                        }
                        writer.write(null, new IIOImage(resized, null, null), parameters);
                    } finally {
                        writer.dispose();
                    }
                }
                String contentType = keepAlpha ? "image/png" : "image/jpeg";
                String extension = keepAlpha ? ".png" : ".jpg";
                log.debug("Normalized avatar from {}x{} {} to {}x{} {}", width, height, format,
                        targetWidth, targetHeight, contentType);
                return new EncodedAvatar(output.toByteArray(), contentType, extension);
            } catch (IIOException e) {
                throw new IllegalArgumentException("Avatar image is corrupted or unreadable", e);
            } finally {
                reader.dispose();
            }
        }
    }

    private String contentTypeForExtension(String extension) {
        return switch (extension) {
            case ".png" -> "image/png";
            case ".webp" -> "image/webp";
            case ".gif" -> "image/gif";
            case ".img" -> "application/octet-stream";
            default -> "image/jpeg";
        };
    }

    private record EncodedAvatar(byte[] bytes, String contentType, String extension) {
        @Override
        public boolean equals(Object other) {
            return other instanceof EncodedAvatar that
                    && Arrays.equals(bytes, that.bytes)
                    && Objects.equals(contentType, that.contentType)
                    && Objects.equals(extension, that.extension);
        }

        @Override
        public int hashCode() {
            int result = Objects.hash(contentType, extension);
            return 31 * result + Arrays.hashCode(bytes);
        }

        @Override
        public String toString() {
            return "EncodedAvatar[bytesLength=" + (bytes != null ? bytes.length : 0)
                    + ", contentType=" + contentType
                    + ", extension=" + extension + "]";
        }
    }
}
