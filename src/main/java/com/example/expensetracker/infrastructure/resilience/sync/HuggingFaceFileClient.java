package com.example.expensetracker.infrastructure.resilience.sync;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.Base64;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Minimal Hugging Face Hub client for the encrypted database snapshot.
 *
 * <p>Hardening notes:</p>
 * <ul>
 *   <li>Repository and path segments are validated against strict patterns and length caps
 *       before being interpolated into request URLs or the NDJSON body.</li>
 *   <li>Redirects are handled manually with {@code Redirect.NEVER} so {@code Authorization}
 *       headers are never forwarded to third-party CDN/LFS hosts.</li>
 *   <li>LFS upload URLs are validated to require HTTPS and reject loopback/private/metadata
 *       addresses to prevent SSRF.</li>
 *   <li>Connect and request timeouts bound every call so a stalled Hub cannot
 *       pin virtual threads.</li>
 * </ul>
 */
public final class HuggingFaceFileClient {

    private static final String REPO_PATTERN = "^[A-Za-z0-9][A-Za-z0-9._-]*/[A-Za-z0-9][A-Za-z0-9._-]*\\z";
    private static final String PATH_PATTERN = "^[A-Za-z0-9._-]++(?:/[A-Za-z0-9._-]++)*+\\z";
    private static final Pattern REPO_REGEX = Pattern.compile(REPO_PATTERN);
    private static final Pattern PATH_REGEX = Pattern.compile(PATH_PATTERN);
    private static final int MAX_REPO_LENGTH = 256;
    private static final int MAX_PATH_LENGTH = 512;
    private static final int MAX_ERROR_BODY_CHARS = 250;
    private static final int MAX_REDIRECTS = 5;

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(120);
    private static final long MAX_INLINE_UPLOAD_BYTES = 5L * 1024 * 1024;

    private static final Set<String> RESTRICTED_LFS_HEADERS = Set.of(
            "host", "connection", "content-length", "expect", "upgrade", "transfer-encoding", "cookie"
    );

    private static final HttpClient HTTP = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(CONNECT_TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    private static final ObjectMapper MAPPER = JsonMapper.builder().build();

    private HuggingFaceFileClient() {}

    /** Uploads to a Space repository (the original, default behaviour). */
    public static void upload(String repo, String path, Path file, String token)
            throws IOException, InterruptedException {
        upload(REPO_TYPE_SPACE, repo, path, file, token);
    }

    public static void upload(String repoType, String repo, String path, Path file, String token)
            throws IOException, InterruptedException {
        requireToken(token);
        if (file == null || !Files.isRegularFile(file)) {
            throw new IllegalArgumentException("Upload file does not exist or is not a regular file");
        }
        long size = Files.size(file);
        if (tryLfsUpload(repoType, repo, path, file, token)) {
            return;
        }
        if (size > MAX_INLINE_UPLOAD_BYTES) {
            throw new IllegalStateException("Hugging Face LFS upload is unavailable for a " + size
                    + " byte database snapshot; refusing to buffer it as an inline commit.");
        }
        uploadInline(repoType, repo, path, Files.readAllBytes(file), token);
    }

    private static void uploadInline(String repoType, String repo, String path, byte[] fileBytes, String token)
            throws IOException, InterruptedException {
        String url = commitUrl(repoType, repo);
        String content = Base64.getEncoder().encodeToString(fileBytes);
        String body = "{\"key\":\"header\",\"value\":{\"summary\":\"Update encrypted Expense Tracker snapshot\"}}\n"
                + "{\"key\":\"file\",\"value\":{\"content\":\"" + content
                + "\",\"encoding\":\"base64\",\"path\":\"" + jsonEscape(requirePath(path)) + "\"}}\n";
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(REQUEST_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/x-ndjson")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            if (response.statusCode() == 403) {
                throw new IllegalStateException("Hugging Face upload rejected (HTTP 403): The configured HF_TOKEN "
                        + "lacks direct write permission to commit to " + repo
                        + ". Configure a User Access Token with 'Write' role in Space Secrets.");
            }
            throw new IllegalStateException("Hugging Face upload failed (HTTP "
                    + response.statusCode() + "): " + truncateBody(response.body()));
        }
    }

    static String lfsBatchUrl(String repoType, String repo) {
        String prefix = switch (apiSegment(repoType)) {
            case "spaces" -> "spaces/";
            case "datasets" -> "datasets/";
            default -> "";
        };
        return "https://huggingface.co/" + prefix + requireRepo(repo) + ".git/info/lfs/objects/batch";
    }

    private static boolean tryLfsUpload(String repoType, String repo, String path, Path file, String token)
            throws IOException, InterruptedException {
        String oid = sha256Hex(file);
        long size = Files.size(file);
        String batchUrl = lfsBatchUrl(repoType, repo);
        String batchPayload = "{\"operation\":\"upload\",\"transfers\":[\"basic\"],\"objects\":[{\"oid\":\""
                + oid + "\",\"size\":" + size + "}],\"hash_algo\":\"sha256\"}";
        HttpRequest batchRequest = HttpRequest.newBuilder(URI.create(batchUrl))
                .timeout(REQUEST_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .header("Accept", "application/vnd.git-lfs+json")
                .POST(HttpRequest.BodyPublishers.ofString(batchPayload))
                .build();
        HttpResponse<String> batchResponse = HTTP.send(batchRequest, HttpResponse.BodyHandlers.ofString());
        if (batchResponse.statusCode() == 404 || batchResponse.statusCode() == 405 || batchResponse.statusCode() == 501) {
            return false;
        }
        if (batchResponse.statusCode() < 200 || batchResponse.statusCode() >= 300) {
            throw new IllegalStateException("Hugging Face LFS negotiation failed (HTTP "
                    + batchResponse.statusCode() + "): " + truncateBody(batchResponse.body()));
        }

        JsonNode objects = MAPPER.readTree(batchResponse.body()).path("objects");
        if (!objects.isArray() || objects.isEmpty()) {
            throw new IllegalStateException("Hugging Face LFS negotiation returned no file object.");
        }
        JsonNode fileObject = objects.get(0);
        if (fileObject.has("error")) {
            throw new IllegalStateException("Hugging Face LFS rejected the snapshot: "
                    + truncateBody(fileObject.path("error").path("message").asString("unknown error")));
        }

        JsonNode uploadAction = fileObject.path("actions").path("upload");
        if (!uploadAction.isMissingNode() && uploadAction.has("href")) {
            URI uploadUri = validateExternalHttpsUri(uploadAction.path("href").asString(), "LFS upload URL");
            HttpRequest.Builder putBuilder = HttpRequest.newBuilder(uploadUri)
                    .timeout(REQUEST_TIMEOUT)
                    .PUT(HttpRequest.BodyPublishers.ofFile(file));
            JsonNode headers = uploadAction.path("header");
            if (headers.isObject()) {
                headers.properties().forEach(entry -> {
                    String headerName = entry.getKey();
                    String headerValue = entry.getValue().asString("");
                    if (isSafeLfsHeader(headerName, headerValue)) {
                        putBuilder.header(headerName, headerValue);
                    }
                });
            }
            HttpResponse<Void> putResponse = HTTP.send(putBuilder.build(), HttpResponse.BodyHandlers.discarding());
            if (putResponse.statusCode() < 200 || putResponse.statusCode() >= 300) {
                throw new IllegalStateException("Hugging Face LFS file upload failed (HTTP "
                        + putResponse.statusCode() + ").");
            }
        }

        String commitUrl = commitUrl(repoType, repo);
        String body = "{\"key\":\"header\",\"value\":{\"summary\":\"Update encrypted Expense Tracker snapshot\"}}\n"
                + "{\"key\":\"lfsFile\",\"value\":{\"path\":\"" + jsonEscape(requirePath(path))
                + "\",\"algo\":\"sha256\",\"oid\":\"" + oid + "\",\"size\":" + size + "}}\n";
        HttpRequest commitRequest = HttpRequest.newBuilder(URI.create(commitUrl))
                .timeout(REQUEST_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/x-ndjson")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> commitResponse = HTTP.send(commitRequest, HttpResponse.BodyHandlers.ofString());
        if (commitResponse.statusCode() < 200 || commitResponse.statusCode() >= 300) {
            throw new IllegalStateException("Hugging Face LFS commit failed (HTTP " + commitResponse.statusCode()
                    + "): " + truncateBody(commitResponse.body()));
        }
        return true;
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
            return java.util.HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm not available", e);
        }
    }

    /**
     * Creates the repository when it does not exist yet. Only datasets and models
     * can be created this way (a Space needs an SDK and is created in the Hub UI),
     * so a Space is a no-op. Existing repositories are detected via metadata lookup
     * first so fine-grained tokens without repo-creation permissions still succeed.
     */
    public static void ensureRepo(String repoType, String repo, boolean isPrivate, String token)
            throws IOException, InterruptedException {
        requireToken(token);
        if ("spaces".equals(apiSegment(repoType))) {
            return;
        }
        if (repoExists(repoType, repo, token)) {
            return;
        }
        String authenticatedUser = fetchWhoamiUsername(token);
        HttpRequest request = HttpRequest.newBuilder(URI.create("https://huggingface.co/api/repos/create"))
                .timeout(REQUEST_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(createRepoBody(repoType, repo, isPrivate, authenticatedUser)))
                .build();
        HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
        int status = response.statusCode();
        if ((status >= 200 && status < 300) || status == 409) {
            return;
        }
        if (status == 403) {
            throw new IllegalStateException("Hugging Face refused to create " + repo + " (HTTP 403): HF_TOKEN needs "
                    + "permission to create repositories. Create the private " + repoType
                    + " repository by hand, or use a token that can create repos.");
        }
        throw new IllegalStateException("Hugging Face repository creation failed (HTTP " + status + "): "
                + truncateBody(response.body()));
    }

    private static boolean repoExists(String repoType, String repo, String token)
            throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(URI.create(repoMetadataUrl(repoType, repo)))
                .timeout(CONNECT_TIMEOUT)
                .header("Authorization", "Bearer " + token)
                .GET()
                .build();
        HttpResponse<Void> response = HTTP.send(request, HttpResponse.BodyHandlers.discarding());
        int status = response.statusCode();
        return status >= 200 && status < 300;
    }

    private static String fetchWhoamiUsername(String token) throws InterruptedException {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create("https://huggingface.co/api/whoami-v2"))
                    .timeout(CONNECT_TIMEOUT)
                    .header("Authorization", "Bearer " + token)
                    .GET()
                    .build();
            HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                return extractWhoamiUsername(response.body());
            }
        } catch (IOException _) {
            // Best-effort lookup; fall back to explicit organization payload if whoami is unreachable.
        }
        return null;
    }

    /** Extracts the authenticated Hugging Face username from a whoami-v2 JSON response. */
    static String extractWhoamiUsername(String body) {
        if (body == null || body.isBlank()) {
            return null;
        }
        try {
            String name = MAPPER.readTree(body).path("name").asString("").trim();
            return name.isEmpty() ? null : name;
        } catch (JacksonException _) {
            return null;
        }
    }

    /** JSON body for POST /api/repos/create. Package-private so it is unit-testable offline. */
    static String createRepoBody(String repoType, String repo, boolean isPrivate) {
        return createRepoBody(repoType, repo, isPrivate, null);
    }

    /**
     * JSON body for POST /api/repos/create. Omits {@code organization} when the repo owner
     * matches the authenticated user's personal namespace, because Hugging Face Hub expects
     * {@code organization} only for organization repositories.
     */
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

    /**
     * Inspects token validity and permissions with the Hugging Face whoami API.
     */
    public static String inspectToken(String token) {
        if (token == null || token.isBlank()) {
            return "HF_TOKEN is missing or blank.";
        }
        if (hasControlChars(token)) {
            return "HF_TOKEN contains invalid control characters.";
        }
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create("https://huggingface.co/api/whoami-v2"))
                    .timeout(CONNECT_TIMEOUT)
                    .header("Authorization", "Bearer " + token)
                    .GET()
                    .build();
            HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 401) {
                return "HF_TOKEN is INVALID or EXPIRED (HTTP 401).";
            }
            if (response.statusCode() == 200) {
                return parseWhoamiDiagnosis(response.body());
            }
            return "Hugging Face whoami returned HTTP " + response.statusCode();
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            return "Failed to verify HF_TOKEN with Hugging Face API: interrupted";
        } catch (Exception e) {
            return "Failed to verify HF_TOKEN with Hugging Face API: " + truncateBody(e.getMessage());
        }
    }

    /** Parses the HF whoami-v2 JSON response without leaking raw account metadata or PII. */
    static String parseWhoamiDiagnosis(String body) {
        if (body == null || body.isBlank()) {
            return "HF_TOKEN is valid (empty scope metadata).";
        }
        try {
            JsonNode root = MAPPER.readTree(body);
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

    /** Downloads from a Space repository (the repo type {@link #upload} writes to by default). */
    public static boolean download(String repo, String path, Path destination, String token)
            throws IOException, InterruptedException {
        return download(REPO_TYPE_SPACE, repo, path, destination, token);
    }

    public static boolean download(String repoType, String repo, String path, Path destination, String token)
            throws IOException, InterruptedException {
        requireToken(token);
        if (destination == null) {
            throw new IllegalArgumentException("Download destination path cannot be null");
        }
        URI currentUri = URI.create(resolveUrl(repoType, repo, path));
        for (int redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder(currentUri)
                    .timeout(REQUEST_TIMEOUT)
                    .GET();
            if (isHuggingFaceHost(currentUri.getHost())) {
                reqBuilder.header("Authorization", "Bearer " + token);
            }
            HttpResponse<InputStream> response = HTTP.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofInputStream());
            int status = response.statusCode();
            try (InputStream bodyStream = response.body()) {
                if (isRedirectStatus(status)) {
                    String location = response.headers().firstValue("Location").orElse(null);
                    if (location == null || location.isBlank()) {
                        throw new IllegalStateException("Hugging Face download redirect missing Location header");
                    }
                    URI resolved = currentUri.resolve(location);
                    currentUri = validateExternalHttpsUri(resolved.toString(), "download redirect URL");
                    continue;
                }
                if (status == 404) {
                    return false;
                }
                if (status != 200) {
                    throw new IllegalStateException("Hugging Face download failed (HTTP " + status + ")");
                }
                Path destAbs = destination.toAbsolutePath().normalize();
                Path parent = destAbs.getParent();
                if (parent != null) {
                    Files.createDirectories(parent);
                }
                Path tempFile = Files.createTempFile(parent != null ? parent : Path.of("."), ".hf-download-", ".tmp");
                try {
                    Files.copy(bodyStream, tempFile, StandardCopyOption.REPLACE_EXISTING);
                    try {
                        Files.move(tempFile, destAbs, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                    } catch (AtomicMoveNotSupportedException _) {
                        Files.move(tempFile, destAbs, StandardCopyOption.REPLACE_EXISTING);
                    }
                } finally {
                    Files.deleteIfExists(tempFile);
                }
                return true;
            }
        }
        throw new IllegalStateException("Hugging Face download exceeded maximum redirect limit");
    }

    private static boolean isRedirectStatus(int status) {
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

    private static boolean isSafeLfsHeader(String name, String value) {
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

    private static boolean hasControlChars(String value) {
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

    private static String truncateBody(String body) {
        if (body == null || body.isBlank()) {
            return "";
        }
        String singleLine = body.replaceAll("[\\r\\n]+", " ").trim();
        return singleLine.length() > MAX_ERROR_BODY_CHARS
                ? singleLine.substring(0, MAX_ERROR_BODY_CHARS) + "…"
                : singleLine;
    }

    public static final String REPO_TYPE_SPACE = "space";
    public static final String REPO_TYPE_DATASET = "dataset";
    public static final String REPO_TYPE_MODEL = "model";

    /** Hub API collection segment for a repo type: spaces, datasets or models. */
    static String apiSegment(String repoType) {
        String type = repoType == null ? REPO_TYPE_SPACE : repoType.trim().toLowerCase(Locale.ROOT);
        return switch (type) {
            case REPO_TYPE_SPACE, "" -> "spaces";
            case REPO_TYPE_DATASET -> "datasets";
            case REPO_TYPE_MODEL -> "models";
            default -> throw new IllegalArgumentException("Invalid Hugging Face repository type");
        };
    }

    /** Metadata endpoint for checking whether a repo exists, e.g. https://huggingface.co/api/datasets/owner/name. */
    static String repoMetadataUrl(String repoType, String repo) {
        return "https://huggingface.co/api/" + apiSegment(repoType) + "/" + requireRepo(repo);
    }

    /** Commit endpoint for the repo type, e.g. https://huggingface.co/api/spaces/owner/name/commit/main. */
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
