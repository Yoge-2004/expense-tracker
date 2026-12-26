package com.example.expensetracker.infrastructure.resilience.snapshot;

import com.example.expensetracker.common.io.RestrictedTempFiles;

import javax.crypto.Cipher;
import javax.crypto.CipherInputStream;
import javax.crypto.CipherOutputStream;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.security.spec.InvalidKeySpecException;
import java.util.Arrays;

/**
 * Streaming AES-256-GCM encryption and decryption for database snapshots (SRP).
 *
 * <p>Wire format: {@code MAGIC("ETDB1") | 16-byte salt | 12-byte IV | AES-256-GCM ciphertext + 128-bit tag},
 * derived with PBKDF2WithHmacSHA256 (600,000 iterations).</p>
 */
public final class SnapshotCrypto {

    private static final byte[] MAGIC = {'E', 'T', 'D', 'B', '1'};
    private static final int ITERATIONS = 600_000;
    private static final int KEY_BITS = 256;
    private static final int SALT_LENGTH = 16;
    private static final int IV_LENGTH = 12;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private SnapshotCrypto() {}

    /**
     * Encrypts {@code input} to {@code output} atomically using streaming AES-256-GCM.
     *
     * @param input    plaintext source file
     * @param output   encrypted destination file
     * @param password encryption passphrase
     * @throws IOException              if file I/O fails
     * @throws GeneralSecurityException if cryptographic initialization or encryption fails
     */
    public static void encrypt(Path input, Path output, String password) throws IOException, GeneralSecurityException {
        validatePaths(input, output, password, "Encryption");
        Path outputAbs = output.toAbsolutePath().normalize();
        Path parent = outputAbs.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }

        byte[] salt = new byte[SALT_LENGTH];
        byte[] iv = new byte[IV_LENGTH];
        SECURE_RANDOM.nextBytes(salt);
        SECURE_RANDOM.nextBytes(iv);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, deriveKey(password, salt), new GCMParameterSpec(128, iv));

        Path tempOut = RestrictedTempFiles.createTempFile(parent != null ? parent : Path.of("."), ".snapshot-enc-", ".tmp");
        try {
            try (var out = Files.newOutputStream(tempOut)) {
                out.write(MAGIC);
                out.write(salt);
                out.write(iv);
                try (var in = Files.newInputStream(input);
                     var encrypted = new CipherOutputStream(out, cipher)) {
                    in.transferTo(encrypted);
                }
            }
            moveAtomically(tempOut, outputAbs);
        } finally {
            Files.deleteIfExists(tempOut);
        }
    }

    /**
     * Decrypts {@code input} to {@code output} atomically using streaming AES-256-GCM.
     *
     * @param input    encrypted snapshot file
     * @param output   decrypted destination file
     * @param password decryption passphrase
     * @throws IOException              if file I/O fails
     * @throws GeneralSecurityException if authentication tag verification or decryption fails
     */
    public static void decrypt(Path input, Path output, String password) throws IOException, GeneralSecurityException {
        validatePaths(input, output, password, "Decryption");
        Path outputAbs = output.toAbsolutePath().normalize();
        Path parent = outputAbs.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }

        int headerLength = MAGIC.length + SALT_LENGTH + IV_LENGTH;
        if (Files.size(input) < headerLength + 16) {
            throw new SecurityException("Invalid encrypted database snapshot");
        }
        try (var raw = Files.newInputStream(input)) {
            byte[] header = raw.readNBytes(headerLength);
            if (header.length < headerLength) {
                throw new SecurityException("Invalid encrypted database snapshot");
            }
            for (int i = 0; i < MAGIC.length; i++) {
                if (header[i] != MAGIC[i]) {
                    throw new SecurityException("Invalid encrypted database snapshot header");
                }
            }
            byte[] salt = Arrays.copyOfRange(header, MAGIC.length, MAGIC.length + SALT_LENGTH);
            byte[] iv = Arrays.copyOfRange(header, MAGIC.length + SALT_LENGTH, headerLength);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, deriveKey(password, salt), new GCMParameterSpec(128, iv));

            Path tempOut = RestrictedTempFiles.createTempFile(parent != null ? parent : Path.of("."), ".snapshot-dec-", ".tmp");
            try {
                try (var decrypted = new CipherInputStream(raw, cipher);
                     var out = Files.newOutputStream(tempOut)) {
                    decrypted.transferTo(out);
                } catch (IOException failure) {
                    if (failure.getCause() instanceof GeneralSecurityException security) {
                        throw security;
                    }
                    throw failure;
                }
                moveAtomically(tempOut, outputAbs);
            } finally {
                Files.deleteIfExists(tempOut);
            }
        }
    }

    private static void validatePaths(Path input, Path output, String password, String opLabel) throws IOException {
        if (input == null || output == null) {
            throw new IllegalArgumentException("Input and output paths cannot be null");
        }
        if (!Files.isRegularFile(input)) {
            throw new IllegalArgumentException("Input file does not exist or is not a regular file: " + input);
        }
        if (password == null || password.isBlank()) {
            throw new IllegalArgumentException(opLabel + " password cannot be null or blank");
        }
        if (Files.exists(output) && Files.isSameFile(input, output)) {
            throw new IllegalArgumentException("Input and output paths must be different files");
        }
    }

    private static void moveAtomically(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException _) {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private static SecretKeySpec deriveKey(String password, byte[] salt)
            throws NoSuchAlgorithmException, InvalidKeySpecException {
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, ITERATIONS, KEY_BITS);
        byte[] encoded = null;
        try {
            encoded = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
                    .generateSecret(spec).getEncoded();
            return new SecretKeySpec(encoded, "AES");
        } finally {
            spec.clearPassword();
            if (encoded != null) {
                Arrays.fill(encoded, (byte) 0);
            }
        }
    }
}
