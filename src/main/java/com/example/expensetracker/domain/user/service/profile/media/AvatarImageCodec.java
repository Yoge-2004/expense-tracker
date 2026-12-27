package com.example.expensetracker.domain.user.service.profile.media;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import javax.imageio.IIOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import lombok.extern.slf4j.Slf4j;

/**
 * Package-private image decoding, safe resizing/re-encoding, and external avatar URL
 * validation helpers for {@link UserAvatarServiceImpl}.
 */
@Slf4j
final class AvatarImageCodec {

    private static final long MAX_IMAGE_PIXELS = 16_777_216L;
    private static final int MAX_IMAGE_DIMENSION = 8_192;
    private static final int AVATAR_DIMENSION = 256;
    private static final Set<String> ALLOWED_EXTERNAL_HOSTS = Set.of(
            "lh3.googleusercontent.com",
            "avatars.githubusercontent.com",
            "secure.gravatar.com",
            "www.gravatar.com"
    );

    private AvatarImageCodec() {}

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

    static EncodedAvatar encodeAvatar(byte[] rawBytes) throws IOException {
        if (rawBytes.length == 0) {
            throw new IllegalArgumentException("Avatar file must not be empty");
        }
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(rawBytes))) {
            if (input == null) {
                throw new IllegalArgumentException("Avatar must be a valid JPEG, PNG, or GIF image");
            }
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new IllegalArgumentException("Avatar must be a valid JPEG, PNG, or GIF image");
            }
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
                if (original == null) {
                    throw new IllegalArgumentException("Avatar image could not be decoded");
                }
                return resizeAndWrite(original, width, height, format);
            } catch (IIOException e) {
                throw new IllegalArgumentException("Avatar image is corrupted or unreadable", e);
            } finally {
                reader.dispose();
            }
        }
    }

    private static EncodedAvatar resizeAndWrite(BufferedImage original, int width, int height, String format) throws IOException {
        boolean keepAlpha = format.equals("png") && original.getColorModel().hasAlpha();
        int targetWidth = Math.min(width, AVATAR_DIMENSION);
        int targetHeight = Math.min(height, AVATAR_DIMENSION);
        if (width > height) {
            targetHeight = Math.max(1, (int) Math.round((double) height * targetWidth / width));
        } else {
            targetWidth = Math.max(1, (int) Math.round((double) width * targetHeight / height));
        }

        int imageType = keepAlpha ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
        BufferedImage resized = new BufferedImage(targetWidth, targetHeight, imageType);
        Graphics2D graphics = resized.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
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
            if (!writers.hasNext()) {
                throw new IOException("No JPEG encoder is available");
            }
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
    }

    static String contentTypeForExtension(String extension) {
        return switch (extension) {
            case ".png" -> "image/png";
            case ".webp" -> "image/webp";
            case ".gif" -> "image/gif";
            case ".img" -> "application/octet-stream";
            default -> "image/jpeg";
        };
    }

    record EncodedAvatar(byte[] bytes, String contentType, String extension) {
        @Override
        public boolean equals(Object other) {
            return other instanceof EncodedAvatar that
                    && Arrays.equals(bytes, that.bytes)
                    && Objects.equals(contentType, that.contentType)
                    && Objects.equals(extension, that.extension);
        }

        @Override
        public int hashCode() {
            return 31 * Objects.hash(contentType, extension) + Arrays.hashCode(bytes);
        }

        @Override
        public String toString() {
            return "EncodedAvatar[bytesLength=" + (bytes != null ? bytes.length : 0)
                    + ", contentType=" + contentType
                    + ", extension=" + extension + "]";
        }
    }
}
