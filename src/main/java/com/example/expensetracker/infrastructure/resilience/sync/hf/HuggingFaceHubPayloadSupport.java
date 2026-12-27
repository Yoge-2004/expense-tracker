package com.example.expensetracker.infrastructure.resilience.sync.hf;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * SHA-256 file hashing, Hugging Face Hub JSON payload construction, whoami parsing,
 * and JSON string escaping helpers extracted from {@link HuggingFaceHubValidation}.
 */
final class HuggingFaceHubPayloadSupport {

    private HuggingFaceHubPayloadSupport() {
    }

    static String sha256Hex(Path file) throws IOException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream input = Files.newInputStream(file)) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    digest.update(buffer, 0, read);
                }
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm not available", e);
        }
    }

    static String extractWhoamiUsername(ObjectMapper mapper, String body) {
        if (body == null || body.isBlank()) {
            return null;
        }
        try {
            String name = mapper.readTree(body).path("name").asString("").trim();
            return name.isEmpty() ? null : name;
        } catch (JacksonException _) {
            return null;
        }
    }

    static String createRepoBody(String repoType, String repo, boolean isPrivate, String authenticatedUser) {
        String validated = HuggingFaceHubValidation.requireRepo(repo);
        int slash = validated.indexOf('/');
        String owner = validated.substring(0, slash);
        String name = validated.substring(slash + 1);
        String type = "datasets".equals(HuggingFaceHubValidation.apiSegment(repoType)) ? "dataset" : "model";
        StringBuilder json = new StringBuilder();
        json.append("{\"type\":\"").append(type)
                .append("\",\"name\":\"").append(jsonEscape(name)).append("\"");
        if (authenticatedUser == null || authenticatedUser.isBlank()
                || !owner.equalsIgnoreCase(authenticatedUser.trim())) {
            json.append(",\"organization\":\"").append(jsonEscape(owner)).append("\"");
        }
        json.append(",\"private\":").append(isPrivate).append("}");
        return json.toString();
    }

    static String parseWhoamiDiagnosis(ObjectMapper mapper, String body) {
        if (body == null || body.isBlank()) {
            return "HF_TOKEN is valid (empty scope metadata).";
        }
        try {
            JsonNode root = mapper.readTree(body);
            JsonNode accessToken = root.path("auth").path("accessToken");
            String role = accessToken.path("role").asString("").trim().toLowerCase(Locale.ROOT);
            if ("write".equals(role)) {
                return "HF_TOKEN is VALID with WRITE scope.";
            }
            if ("read".equals(role)) {
                return "HF_TOKEN has READ-ONLY scope. Direct write/backup requires a token with 'Write' role.";
            }
            JsonNode scoped = accessToken.path("fineGrained").path("scoped");
            if (scoped.isArray()) {
                for (JsonNode entry : scoped) {
                    JsonNode permissions = entry.path("permissions");
                    if (permissions.isArray()) {
                        for (JsonNode perm : permissions) {
                            String permText = perm.asString("");
                            if ("repo.content.write".equals(permText) || "repo.write".equals(permText)) {
                                return "HF_TOKEN is VALID with WRITE scope.";
                            }
                        }
                    }
                }
            }
            return "HF_TOKEN is valid (fine-grained or custom scope; verify repository write permissions).";
        } catch (JacksonException _) {
            return "HF_TOKEN is valid (unparseable scope metadata).";
        }
    }

    static String jsonEscape(String value) {
        StringBuilder sb = new StringBuilder(value.length() + 8);
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        return sb.toString();
    }
}
