package com.example.expensetracker.common.io;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Shared factory for owner-only temporary files ({@code rw-------}) and directories ({@code rwx------})
 * with portable non-POSIX fallback (DRY).
 */
public final class RestrictedTempFiles {

    private static final Logger log = LoggerFactory.getLogger(RestrictedTempFiles.class);

    private RestrictedTempFiles() {}

    /**
     * Creates an owner-only temporary file in {@code dir}.
     *
     * @param dir    parent directory (falls back to system temp directory if {@code null})
     * @param prefix filename prefix
     * @param suffix filename suffix
     * @return path to the newly created owner-only temporary file
     * @throws IOException if file creation fails
     */
    @SuppressWarnings("java:S5443")
    public static Path createTempFile(Path dir, String prefix, String suffix) throws IOException {
        try {
            var attr = PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------"));
            return dir != null
                    ? Files.createTempFile(dir, prefix, suffix, attr)
                    : Files.createTempFile(prefix, suffix, attr);
        } catch (UnsupportedOperationException | SecurityException _) {
            Path file = dir != null
                    ? Files.createTempFile(dir, prefix, suffix)
                    : Files.createTempFile(prefix, suffix);
            restrictPermissions(file.toFile(), false);
            return file;
        }
    }

    /**
     * Creates an owner-only temporary file in the system temporary directory.
     *
     * @param prefix filename prefix
     * @param suffix filename suffix
     * @return path to the newly created owner-only temporary file
     * @throws IOException if file creation fails
     */
    public static Path createTempFile(String prefix, String suffix) throws IOException {
        return createTempFile(null, prefix, suffix);
    }

    /**
     * Creates an owner-only temporary directory in the system temporary directory.
     *
     * @param prefix directory name prefix
     * @return path to the newly created owner-only temporary directory
     * @throws IOException if directory creation fails
     */
    @SuppressWarnings("java:S5443")
    public static Path createTempDirectory(String prefix) throws IOException {
        try {
            var attr = PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------"));
            return Files.createTempDirectory(prefix, attr);
        } catch (UnsupportedOperationException | SecurityException _) {
            Path dir = Files.createTempDirectory(prefix);
            restrictPermissions(dir.toFile(), true);
            return dir;
        }
    }

    private static void restrictPermissions(File raw, boolean executable) {
        if (!raw.setReadable(false, false) || !raw.setReadable(true, true)
                || !raw.setWritable(false, false) || !raw.setWritable(true, true)) {
            log.debug("Could not tighten read/write permissions on temp path {}", raw.getName());
        }
        if (executable && (!raw.setExecutable(false, false) || !raw.setExecutable(true, true))) {
            log.debug("Could not tighten execute permissions on temp directory {}", raw.getName());
        }
    }
}
