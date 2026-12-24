package com.example.expensetracker.domain.ai.service;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * Default {@link ReceiptOcrService} implementation combining image preprocessing,
 * bounded Tesseract extraction, and receipt parsing.
 */
@Slf4j
@Service
public class ReceiptOcrServiceImpl implements ReceiptOcrService {

    static final long MAX_TEXT_FILE_BYTES = 1_048_576L;
    static final long MAX_IMAGE_FILE_BYTES = 15L * 1024 * 1024;
    private static final int MAX_OCR_STDOUT_BYTES = 1_048_576;
    private static final long TESSERACT_TIMEOUT_SECONDS = 15L;
    private static final long STDOUT_DRAIN_TIMEOUT_SECONDS = 2L;
    private static final Pattern SAFE_EXTENSION_PATTERN = Pattern.compile("^\\.[a-z0-9]{2,5}$");

    private final ReceiptImagePreprocessor imagePreprocessor;
    private final ReceiptTextParser textParser;

    public ReceiptOcrServiceImpl() {
        this(new ReceiptImagePreprocessor(), new ReceiptTextParser(), null);
    }

    public ReceiptOcrServiceImpl(MlInferenceClient mlInferenceClient) {
        this(new ReceiptImagePreprocessor(), new ReceiptTextParser(mlInferenceClient), mlInferenceClient);
    }

    @Autowired
    public ReceiptOcrServiceImpl(
            ReceiptImagePreprocessor imagePreprocessor,
            ReceiptTextParser textParser,
            @Autowired(required = false) MlInferenceClient mlInferenceClient) {
        this.imagePreprocessor = imagePreprocessor != null ? imagePreprocessor : new ReceiptImagePreprocessor();
        this.textParser = textParser != null ? textParser : new ReceiptTextParser(mlInferenceClient);
    }

    @Override
    public Map<String, Object> processReceipt(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Receipt file must not be empty");
        }

        String filename = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase(Locale.ROOT) : "";
        String contentType = file.getContentType() != null ? file.getContentType().toLowerCase(Locale.ROOT) : "";

        boolean isImage = contentType.startsWith("image/")
                || filename.endsWith(".png")
                || filename.endsWith(".jpg")
                || filename.endsWith(".jpeg")
                || filename.endsWith(".webp");

        String extractedText;
        if (isImage) {
            if (file.getSize() > MAX_IMAGE_FILE_BYTES) {
                throw new IllegalArgumentException("Receipt image file exceeds 15 MB limit");
            }
            extractedText = extractTextFromImageFile(file);
        } else {
            if (file.getSize() > MAX_TEXT_FILE_BYTES) {
                throw new IllegalArgumentException("Text receipt file exceeds 1 MB limit");
            }
            extractedText = readTextFileSafely(file);
        }

        if (extractedText.isBlank()) {
            return Map.of(
                    "success", false,
                    "message", "Unable to extract readable text from receipt. Please verify image clarity.",
                    "rawText", ""
            );
        }

        Map<String, Object> parsed = parseReceiptText(extractedText);
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("success", true);
        response.put("rawText", extractedText);
        response.putAll(parsed);
        return response;
    }

    private String readTextFileSafely(MultipartFile file) {
        try {
            return new String(file.getBytes(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            log.warn("Failed to read text receipt file directly: {}", LoggingUtils.sanitize(e.getMessage()));
            return "";
        }
    }

    @SuppressWarnings("java:S5443") // Temp file is restricted to owner-only permissions (POSIX rw-------) with non-POSIX fallback
    private String extractTextFromImageFile(MultipartFile file) {
        Path tempPath = null;
        try {
            String ext = resolveSafeExtension(file.getOriginalFilename());
            tempPath = createOwnerOnlyTempFile(ext);

            imagePreprocessor.preprocessAndSaveImage(file, tempPath);
            String absPath = tempPath.toAbsolutePath().normalize().toString();

            // Attempt 1: PSM 4 (single column variable size, optimal for receipts) with 300 DPI
            String text = runTesseractCommand(List.of("tesseract", absPath, "stdout", "--dpi", "300", "--psm", "4", "-l", "eng"));
            if (text.isBlank()) {
                // Attempt 2: PSM 6 (single uniform text block)
                text = runTesseractCommand(List.of("tesseract", absPath, "stdout", "--dpi", "300", "--psm", "6", "-l", "eng"));
            }
            if (text.isBlank()) {
                // Attempt 3: Default layout
                text = runTesseractCommand(List.of("tesseract", absPath, "stdout", "-l", "eng"));
            }
            return text;
        } catch (Exception ex) {
            log.error("OCR execution failed for uploaded receipt: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "";
        } finally {
            if (tempPath != null) {
                try {
                    Files.deleteIfExists(tempPath);
                } catch (Exception e) {
                    log.warn("Failed to delete temp OCR receipt file {}: {}",
                            LoggingUtils.sanitize(String.valueOf(tempPath.getFileName())),
                            LoggingUtils.sanitize(e.getMessage()));
                }
            }
        }
    }

    static String resolveSafeExtension(String originalFilename) {
        if (originalFilename != null) {
            int dot = originalFilename.lastIndexOf('.');
            if (dot != -1) {
                String sub = originalFilename.substring(dot).toLowerCase(Locale.ROOT);
                if (SAFE_EXTENSION_PATTERN.matcher(sub).matches()) {
                    return sub;
                }
            }
        }
        return ".png";
    }

    private static Path createOwnerOnlyTempFile(String ext) throws Exception {
        try {
            Set<PosixFilePermission> perms = PosixFilePermissions.fromString("rw-------");
            FileAttribute<Set<PosixFilePermission>> attr = PosixFilePermissions.asFileAttribute(perms);
            return Files.createTempFile("ocr-receipt-", ext, attr);
        } catch (UnsupportedOperationException | SecurityException _) {
            Path tempPath = Files.createTempFile("ocr-receipt-", ext);
            File tempFile = tempPath.toFile();
            tempFile.setReadable(false, false);
            tempFile.setReadable(true, true);
            tempFile.setWritable(false, false);
            tempFile.setWritable(true, true);
            return tempPath;
        }
    }

    private String runTesseractCommand(List<String> command) {
        try {
            ProcessBuilder pb = new ProcessBuilder(command);
            // Tesseract spawns one OpenMP thread per visible core; on a shared container that oversubscribes the CPU.
            pb.environment().put("OMP_THREAD_LIMIT", "1");
            pb.redirectError(ProcessBuilder.Redirect.DISCARD);
            Process process = pb.start();
            try {
                CompletableFuture<String> outputFuture = CompletableFuture.supplyAsync(
                        () -> readBoundedStdout(process),
                        task -> Thread.ofVirtual().name("ocr-stdout-drainer").start(task));

                boolean finished = process.waitFor(TESSERACT_TIMEOUT_SECONDS, TimeUnit.SECONDS);
                if (!finished) {
                    process.destroyForcibly();
                    outputFuture.cancel(true);
                    log.warn("Tesseract OCR process timed out after {}s", TESSERACT_TIMEOUT_SECONDS);
                    return "";
                }
                int exitCode = process.exitValue();
                String output;
                try {
                    output = outputFuture.get(STDOUT_DRAIN_TIMEOUT_SECONDS, TimeUnit.SECONDS).trim();
                } catch (TimeoutException _) {
                    outputFuture.cancel(true);
                    log.warn("Tesseract OCR stdout drain timed out after {}s", STDOUT_DRAIN_TIMEOUT_SECONDS);
                    return "";
                }
                if (exitCode != 0 && output.isEmpty()) {
                    log.debug("Tesseract exited with non-zero status {}", exitCode);
                }
                return output;
            } finally {
                if (process.isAlive()) {
                    process.destroyForcibly();
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.warn("Tesseract command was interrupted: {}", LoggingUtils.sanitize(e.getMessage()));
            return "";
        } catch (Exception e) {
            log.warn("Tesseract command execution failed: {}", LoggingUtils.sanitize(e.getMessage()));
            return "";
        }
    }

    private static String readBoundedStdout(Process process) {
        try (InputStream is = process.getInputStream()) {
            return new String(is.readNBytes(MAX_OCR_STDOUT_BYTES), StandardCharsets.UTF_8);
        } catch (Exception _) {
            return "";
        }
    }

    @Override
    public Map<String, Object> parseReceiptText(String text) {
        return textParser.parseReceiptText(text);
    }
}
