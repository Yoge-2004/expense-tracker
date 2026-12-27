package com.example.expensetracker.infrastructure.resilience.sync.failover;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;

/**
 * Owner-only temporary file creation and transient Hugging Face token-diagnosis classification
 * extracted from {@link FailoverSnapshotSupport} (SRP).
 */
@Slf4j
final class FailoverTempFileSupport {

    private FailoverTempFileSupport() {
    }

    /** Creates an owner-readable/writable temporary file inside a dedicated, non-symlink failover directory. */
    @SuppressWarnings({"java:S5443", "java:S899"})
    static Path createSecureTempFile(String suffix) throws IOException {
        final String prefix = "expense-db-";
        Path tempDir = Path.of(System.getProperty("java.io.tmpdir"), "expense-tracker-failover");
        Set<PosixFilePermission> ownerRwx = EnumSet.of(
                PosixFilePermission.OWNER_READ,
                PosixFilePermission.OWNER_WRITE,
                PosixFilePermission.OWNER_EXECUTE
        );

        if (Files.isSymbolicLink(tempDir)) {
            throw new IOException("Refusing to use symbolic link as failover temp directory: " + tempDir);
        }
        if (!Files.exists(tempDir, LinkOption.NOFOLLOW_LINKS)) {
            try {
                FileAttribute<Set<PosixFilePermission>> dirAttr = PosixFilePermissions.asFileAttribute(ownerRwx);
                Files.createDirectories(tempDir, dirAttr);
            } catch (UnsupportedOperationException _) {
                Files.createDirectories(tempDir);
                enforceOwnerOnlyDirFallback(tempDir);
            }
        } else if (!Files.isDirectory(tempDir, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("Failover temp path exists and is not a directory: " + tempDir);
        } else {
            try {
                Files.setPosixFilePermissions(tempDir, ownerRwx);
            } catch (UnsupportedOperationException _) {
                enforceOwnerOnlyDirFallback(tempDir);
            }
        }

        try {
            FileAttribute<Set<PosixFilePermission>> fileAttr = PosixFilePermissions.asFileAttribute(
                    EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE)
            );
            return Files.createTempFile(tempDir, prefix, suffix, fileAttr);
        } catch (UnsupportedOperationException _) {
            Path file = Files.createTempFile(tempDir, prefix, suffix);
            File f = file.toFile();
            boolean rOk = f.setReadable(true, true);
            boolean wOk = f.setWritable(true, true);
            boolean xOk = f.setExecutable(false, false);
            if (!rOk || !wOk || !xOk) {
                log.debug("Notice: strict file permissions could not be fully enforced on temp file");
            }
            return file;
        }
    }

    private static void enforceOwnerOnlyDirFallback(Path tempDir) {
        File dirFile = tempDir.toFile();
        boolean rOk = dirFile.setReadable(true, true);
        boolean wOk = dirFile.setWritable(true, true);
        boolean xOk = dirFile.setExecutable(true, true);
        if (!rOk || !wOk || !xOk) {
            log.debug("Notice: strict directory permissions could not be fully enforced on temp dir");
        }
    }

    /** Returns true when a Hugging Face token-diagnosis message reflects a transient network/5xx/429 failure. */
    static boolean isTransientTokenDiagnosis(String diagnosis) {
        if (diagnosis == null || diagnosis.isBlank()) {
            return true;
        }
        String lower = diagnosis.toLowerCase(Locale.ROOT);
        return lower.contains("unreachable") || lower.contains("timeout") || lower.contains("timed out")
                || lower.contains("failed to reach") || lower.contains("failed to verify")
                || lower.contains("interrupted") || lower.contains("connection") || lower.contains("network")
                || lower.contains("http 429") || lower.contains("http 5");
    }
}
