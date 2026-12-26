package com.example.expensetracker.infrastructure.resilience.sync;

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
import java.time.Duration;
import java.util.Base64;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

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

    public static final String REPO_TYPE_SPACE = "space";
    public static final String REPO_TYPE_DATASET = "dataset";
    public static final String REPO_TYPE_MODEL = "model";

    private static final int MAX_REDIRECTS = 5;
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(10);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(120);
    private static final long MAX_INLINE_UPLOAD_BYTES = 5L * 1024 * 1024;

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
                    + response.statusCode() + "): " + HuggingFaceHubValidation.truncateBody(response.body()));
        }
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
                    + batchResponse.statusCode() + "): " + HuggingFaceHubValidation.truncateBody(batchResponse.body()));
        }

        JsonNode objects = MAPPER.readTree(batchResponse.body()).path("objects");
        if (!objects.isArray() || objects.isEmpty()) {
            throw new IllegalStateException("Hugging Face LFS negotiation returned no file object.");
        }
        JsonNode fileObject = objects.get(0);
        if (fileObject.has("error")) {
            throw new IllegalStateException("Hugging Face LFS rejected the snapshot: "
                    + HuggingFaceHubValidation.truncateBody(fileObject.path("error").path("message").asString("unknown error")));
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
                    if (HuggingFaceHubValidation.isSafeLfsHeader(headerName, headerValue)) {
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
                    + "): " + HuggingFaceHubValidation.truncateBody(commitResponse.body()));
        }
        return true;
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
                + HuggingFaceHubValidation.truncateBody(response.body()));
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

    /**
     * Inspects token validity and permissions with the Hugging Face whoami API.
     */
    public static String inspectToken(String token) {
        if (token == null || token.isBlank()) {
            return "HF_TOKEN is missing or blank.";
        }
        if (HuggingFaceHubValidation.hasControlChars(token)) {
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
            return "Failed to verify HF_TOKEN with Hugging Face API: " + HuggingFaceHubValidation.truncateBody(e.getMessage());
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
                if (HuggingFaceHubValidation.isRedirectStatus(status)) {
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

    static String lfsBatchUrl(String repoType, String repo) {
        return HuggingFaceHubValidation.lfsBatchUrl(repoType, repo);
    }

    static String sha256Hex(Path file) throws IOException {
        return HuggingFaceHubValidation.sha256Hex(file);
    }

    static String extractWhoamiUsername(String body) {
        return HuggingFaceHubValidation.extractWhoamiUsername(MAPPER, body);
    }

    static String createRepoBody(String repoType, String repo, boolean isPrivate) {
        return createRepoBody(repoType, repo, isPrivate, null);
    }

    static String createRepoBody(String repoType, String repo, boolean isPrivate, String authenticatedUser) {
        return HuggingFaceHubValidation.createRepoBody(repoType, repo, isPrivate, authenticatedUser);
    }

    static String parseWhoamiDiagnosis(String body) {
        return HuggingFaceHubValidation.parseWhoamiDiagnosis(MAPPER, body);
    }

    static boolean isHuggingFaceHost(String host) {
        return HuggingFaceHubValidation.isHuggingFaceHost(host);
    }

    static URI validateExternalHttpsUri(String rawUrl, String label) {
        return HuggingFaceHubValidation.validateExternalHttpsUri(rawUrl, label);
    }

    static String requireToken(String token) {
        return HuggingFaceHubValidation.requireToken(token);
    }

    static String apiSegment(String repoType) {
        return HuggingFaceHubValidation.apiSegment(repoType);
    }

    static String repoMetadataUrl(String repoType, String repo) {
        return HuggingFaceHubValidation.repoMetadataUrl(repoType, repo);
    }

    static String commitUrl(String repoType, String repo) {
        return HuggingFaceHubValidation.commitUrl(repoType, repo);
    }

    static String resolveUrl(String repoType, String repo, String path) {
        return HuggingFaceHubValidation.resolveUrl(repoType, repo, path);
    }

    static String requireRepo(String repo) {
        return HuggingFaceHubValidation.requireRepo(repo);
    }

    static String requirePath(String path) {
        return HuggingFaceHubValidation.requirePath(path);
    }

    static String jsonEscape(String value) {
        return HuggingFaceHubValidation.jsonEscape(value);
    }
}
