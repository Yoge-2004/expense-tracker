package com.example.expensetracker.infrastructure.resilience.sync;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * URL builders, SSRF/header validation, SHA-256 hashing, and JSON payload/response
 * helpers shared by {@link HuggingFaceFileClient}.
 */
final class HuggingFaceHubValidation {

    private static final String REPO_PATTERN = "^[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*\\z";
    private static final String PATH_PATTERN = "^[A-Za-z0-9._-]++(?:/[A-Za-z0-9._-]++)*+\\z";
    private static final Pattern REPO_REGEX = Pattern.compile(REPO_PATTERN);
    private static final Pattern PATH_REGEX = Pattern.compile(PATH_PATTERN);
    private static final int MAX_REPO_LENGTH = 256;
    private static final int MAX_PATH_LENGTH = 512;
    private static final int MAX_ERROR_BODY_CHARS = 250;

    private static final Set<String> RESTRICTED_LFS_HEADERS = Set.of(
            "host", "connection", "content-length", "expect", "upgrade", "transfer-encoding", "cookie"
    );

    private HuggingFaceHubValidation() {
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
        String validated = requireRepo(repo);
        int slash = validated.indexOf('/');
        String owner = validated.substring(0, slash);
        String name = validated.substring(slash + 1);
        String type = "datasets".equals(apiSegment(repoType)) ? "dataset" : "model";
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

    static boolean isRedirectStatus(int status) {
        return status == 301 || status == 302 || status == 303 || status == 307 || status == 308;
    }

    static boolean isHuggingFaceHost(String host) {
        if (host == null) {
            return false;
        }
        String lower = host.toLowerCase(Locale.ROOT);
        return lower.equals("huggingface.co") || lower.endsWith(".huggingface.co");
    }

    static URI validateExternalHttpsUri(String rawUrl, String label) {
        if (rawUrl == null || rawUrl.isBlank() || hasControlChars(rawUrl)) {
            throw new IllegalArgumentException("Invalid " + label);
        }
        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Invalid " + label, e);
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new IllegalArgumentException(label + " must use HTTPS");
        }
        if (uri.getUserInfo() != null) {
            throw new IllegalArgumentException(label + " must not contain userinfo");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank() || isForbiddenHost(host)) {
            throw new IllegalArgumentException(label + " targets a disallowed host");
        }
        return uri;
    }

    private static boolean isForbiddenHost(String host) {
        String lower = host.toLowerCase(Locale.ROOT);
        if (lower.startsWith("[") && lower.endsWith("]")) {
            lower = lower.substring(1, lower.length() - 1);
        }
        if (lower.equals("localhost") || lower.endsWith(".localhost") || lower.equals("0.0.0.0")
                || lower.equals("::1") || lower.equals("::") || lower.startsWith("fe80:")
                || lower.startsWith("fc") || lower.startsWith("fd")) {
            return true;
        }
        if (lower.startsWith("127.") || lower.startsWith("10.") || lower.startsWith("169.254.")
                || lower.startsWith("192.168.")) {
            return true;
        }
        if (lower.startsWith("172.")) {
            String[] parts = lower.split("\\.");
            if (parts.length == 4) {
                try {
                    int second = Integer.parseInt(parts[1]);
                    if (second >= 16 && second <= 31) {
                        return true;
                    }
                } catch (NumberFormatException _) {
                    // Not an IPv4 literal
                }
            }
        }
        return false;
    }

    static boolean isSafeLfsHeader(String name, String value) {
        if (name == null || name.isBlank() || hasControlChars(name) || hasControlChars(value)) {
            return false;
        }
        return !RESTRICTED_LFS_HEADERS.contains(name.trim().toLowerCase(Locale.ROOT));
    }

    static String requireToken(String token) {
        if (token == null || token.isBlank() || hasControlChars(token)) {
            throw new IllegalArgumentException("Invalid Hugging Face token");
        }
        return token;
    }

    static boolean hasControlChars(String value) {
        if (value == null) {
            return false;
        }
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch <= 0x1F || ch == 0x7F) {
                return true;
            }
        }
        return false;
    }

    static String truncateBody(String body) {
        if (body == null || body.isBlank()) {
            return "";
        }
        String singleLine = body.replaceAll("[\\r\\n]+", " ").trim();
        return singleLine.length() > MAX_ERROR_BODY_CHARS
                ? singleLine.substring(0, MAX_ERROR_BODY_CHARS) + "…"
                : singleLine;
    }

    static String apiSegment(String repoType) {
        String type = repoType == null ? HuggingFaceFileClient.REPO_TYPE_SPACE : repoType.trim().toLowerCase(Locale.ROOT);
        return switch (type) {
            case HuggingFaceFileClient.REPO_TYPE_SPACE, "" -> "spaces";
            case HuggingFaceFileClient.REPO_TYPE_DATASET -> "datasets";
            case HuggingFaceFileClient.REPO_TYPE_MODEL -> "models";
            default -> throw new IllegalArgumentException("Invalid Hugging Face repository type");
        };
    }

    static String lfsBatchUrl(String repoType, String repo) {
        String prefix = switch (apiSegment(repoType)) {
            case "spaces" -> "spaces/";
            case "datasets" -> "datasets/";
            default -> "";
        };
        return "https://huggingface.co/" + prefix + requireRepo(repo) + ".git/info/lfs/objects/batch";
    }

    static String repoMetadataUrl(String repoType, String repo) {
        return "https://huggingface.co/api/" + apiSegment(repoType) + "/" + requireRepo(repo);
    }

    static String commitUrl(String repoType, String repo) {
        return "https://huggingface.co/api/" + apiSegment(repoType) + "/" + requireRepo(repo) + "/commit/main";
    }

    static String resolveUrl(String repoType, String repo, String path) {
        String prefix = switch (apiSegment(repoType)) {
            case "spaces" -> "spaces/";
            case "datasets" -> "datasets/";
            default -> "";
        };
        return "https://huggingface.co/" + prefix + requireRepo(repo) + "/resolve/main/"
                + requirePath(path) + "?download=true";
    }

    static String requireRepo(String repo) {
        if (repo == null || repo.length() > MAX_REPO_LENGTH || !REPO_REGEX.matcher(repo).matches()) {
            throw new IllegalArgumentException("Invalid Hugging Face repository identifier");
        }
        return repo;
    }

    static String requirePath(String path) {
        if (path == null || path.length() > MAX_PATH_LENGTH || !PATH_REGEX.matcher(path).matches() || path.contains("..")) {
            throw new IllegalArgumentException("Invalid Hugging Face file path");
        }
        return path;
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
