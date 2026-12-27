package com.example.expensetracker.infrastructure.resilience.sync.hf;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Minimal Hugging Face Hub client for the encrypted database snapshot.
 * Delegates LFS/inline upload and redirect-safe download mechanics to
 * {@link HuggingFaceTransferClient} and URL/payload validation to
 * {@link HuggingFaceHubValidation} (SRP).
 */
public final class HuggingFaceFileClient {

    public static final String REPO_TYPE_SPACE = "space";
    public static final String REPO_TYPE_DATASET = "dataset";
    public static final String REPO_TYPE_MODEL = "model";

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
        if (HuggingFaceTransferClient.tryLfsUpload(HTTP, MAPPER, REQUEST_TIMEOUT, repoType, repo, path, file, token)) {
            return;
        }
        if (size > MAX_INLINE_UPLOAD_BYTES) {
            throw new IllegalStateException("Hugging Face LFS upload is unavailable for a " + size
                    + " byte database snapshot; refusing to buffer it as an inline commit.");
        }
        HuggingFaceTransferClient.uploadInline(HTTP, REQUEST_TIMEOUT, repoType, repo, path, Files.readAllBytes(file), token);
    }

    /**
     * Creates the repository when it does not exist yet (no-op for Spaces).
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

    /** Inspects token validity and permissions with the Hugging Face whoami API. */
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
        return HuggingFaceTransferClient.download(HTTP, REQUEST_TIMEOUT, repoType, repo, path, destination, token);
    }

    static String lfsBatchUrl(String repoType, String repo) { return HuggingFaceHubValidation.lfsBatchUrl(repoType, repo); }
    static String sha256Hex(Path file) throws IOException { return HuggingFaceHubValidation.sha256Hex(file); }
    static String extractWhoamiUsername(String body) { return HuggingFaceHubValidation.extractWhoamiUsername(MAPPER, body); }
    static String createRepoBody(String repoType, String repo, boolean isPrivate) { return createRepoBody(repoType, repo, isPrivate, null); }
    static String createRepoBody(String repoType, String repo, boolean isPrivate, String authenticatedUser) { return HuggingFaceHubValidation.createRepoBody(repoType, repo, isPrivate, authenticatedUser); }
    static String parseWhoamiDiagnosis(String body) { return HuggingFaceHubValidation.parseWhoamiDiagnosis(MAPPER, body); }
    static boolean isHuggingFaceHost(String host) { return HuggingFaceHubValidation.isHuggingFaceHost(host); }
    static URI validateExternalHttpsUri(String rawUrl, String label) { return HuggingFaceHubValidation.validateExternalHttpsUri(rawUrl, label); }
    static String requireToken(String token) { return HuggingFaceHubValidation.requireToken(token); }
    static String apiSegment(String repoType) { return HuggingFaceHubValidation.apiSegment(repoType); }
    static String repoMetadataUrl(String repoType, String repo) { return HuggingFaceHubValidation.repoMetadataUrl(repoType, repo); }
    static String commitUrl(String repoType, String repo) { return HuggingFaceHubValidation.commitUrl(repoType, repo); }
    static String resolveUrl(String repoType, String repo, String path) { return HuggingFaceHubValidation.resolveUrl(repoType, repo, path); }
    static String requireRepo(String repo) { return HuggingFaceHubValidation.requireRepo(repo); }
    static String requirePath(String path) { return HuggingFaceHubValidation.requirePath(path); }
    static String jsonEscape(String value) { return HuggingFaceHubValidation.jsonEscape(value); }
}
