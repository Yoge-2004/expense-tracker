package com.example.expensetracker.infrastructure.resilience.sync.hf;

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

/**
 * Package-private HTTP transfer helpers for {@link HuggingFaceFileClient}:
 * Git LFS upload negotiation/commit, inline NDJSON upload, and redirect-safe streaming download (SRP).
 */
final class HuggingFaceTransferClient {

    private static final int MAX_REDIRECTS = 5;

    private HuggingFaceTransferClient() {}

    static void uploadInline(
            HttpClient http,
            Duration requestTimeout,
            String repoType,
            String repo,
            String path,
            byte[] fileBytes,
            String token) throws IOException, InterruptedException {
        String url = HuggingFaceHubValidation.commitUrl(repoType, repo);
        String content = Base64.getEncoder().encodeToString(fileBytes);
        String body = "{\"key\":\"header\",\"value\":{\"summary\":\"Update encrypted Expense Tracker snapshot\"}}\n"
                + "{\"key\":\"file\",\"value\":{\"content\":\"" + content
                + "\",\"encoding\":\"base64\",\"path\":\""
                + HuggingFaceHubValidation.jsonEscape(HuggingFaceHubValidation.requirePath(path)) + "\"}}\n";
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(requestTimeout)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/x-ndjson")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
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

    static boolean tryLfsUpload(
            HttpClient http,
            ObjectMapper mapper,
            Duration requestTimeout,
            String repoType,
            String repo,
            String path,
            Path file,
            String token) throws IOException, InterruptedException {
        String oid = HuggingFaceHubValidation.sha256Hex(file);
        long size = Files.size(file);
        String batchUrl = HuggingFaceHubValidation.lfsBatchUrl(repoType, repo);
        String batchPayload = "{\"operation\":\"upload\",\"transfers\":[\"basic\"],\"objects\":[{\"oid\":\""
                + oid + "\",\"size\":" + size + "}],\"hash_algo\":\"sha256\"}";
        HttpRequest batchRequest = HttpRequest.newBuilder(URI.create(batchUrl))
                .timeout(requestTimeout)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/json")
                .header("Accept", "application/vnd.git-lfs+json")
                .POST(HttpRequest.BodyPublishers.ofString(batchPayload))
                .build();
        HttpResponse<String> batchResponse = http.send(batchRequest, HttpResponse.BodyHandlers.ofString());
        if (batchResponse.statusCode() == 404 || batchResponse.statusCode() == 405 || batchResponse.statusCode() == 501) {
            return false;
        }
        if (batchResponse.statusCode() < 200 || batchResponse.statusCode() >= 300) {
            throw new IllegalStateException("Hugging Face LFS negotiation failed (HTTP "
                    + batchResponse.statusCode() + "): " + HuggingFaceHubValidation.truncateBody(batchResponse.body()));
        }

        JsonNode objects = mapper.readTree(batchResponse.body()).path("objects");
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
            URI uploadUri = HuggingFaceHubValidation.validateExternalHttpsUri(
                    uploadAction.path("href").asString(), "LFS upload URL");
            HttpRequest.Builder putBuilder = HttpRequest.newBuilder(uploadUri)
                    .timeout(requestTimeout)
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
            HttpResponse<Void> putResponse = http.send(putBuilder.build(), HttpResponse.BodyHandlers.discarding());
            if (putResponse.statusCode() < 200 || putResponse.statusCode() >= 300) {
                throw new IllegalStateException("Hugging Face LFS file upload failed (HTTP "
                        + putResponse.statusCode() + ").");
            }
        }

        String commitUrl = HuggingFaceHubValidation.commitUrl(repoType, repo);
        String body = "{\"key\":\"header\",\"value\":{\"summary\":\"Update encrypted Expense Tracker snapshot\"}}\n"
                + "{\"key\":\"lfsFile\",\"value\":{\"path\":\""
                + HuggingFaceHubValidation.jsonEscape(HuggingFaceHubValidation.requirePath(path))
                + "\",\"algo\":\"sha256\",\"oid\":\"" + oid + "\",\"size\":" + size + "}}\n";
        HttpRequest commitRequest = HttpRequest.newBuilder(URI.create(commitUrl))
                .timeout(requestTimeout)
                .header("Authorization", "Bearer " + token)
                .header("Content-Type", "application/x-ndjson")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> commitResponse = http.send(commitRequest, HttpResponse.BodyHandlers.ofString());
        if (commitResponse.statusCode() < 200 || commitResponse.statusCode() >= 300) {
            throw new IllegalStateException("Hugging Face LFS commit failed (HTTP " + commitResponse.statusCode()
                    + "): " + HuggingFaceHubValidation.truncateBody(commitResponse.body()));
        }
        return true;
    }

    static boolean download(
            HttpClient http,
            Duration requestTimeout,
            String repoType,
            String repo,
            String path,
            Path destination,
            String token) throws IOException, InterruptedException {
        HuggingFaceHubValidation.requireToken(token);
        if (destination == null) {
            throw new IllegalArgumentException("Download destination path cannot be null");
        }
        URI currentUri = URI.create(HuggingFaceHubValidation.resolveUrl(repoType, repo, path));
        for (int redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder(currentUri)
                    .timeout(requestTimeout)
                    .GET();
            if (HuggingFaceHubValidation.isHuggingFaceHost(currentUri.getHost())) {
                reqBuilder.header("Authorization", "Bearer " + token);
            }
            HttpResponse<InputStream> response = http.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofInputStream());
            int status = response.statusCode();
            try (InputStream bodyStream = response.body()) {
                if (HuggingFaceHubValidation.isRedirectStatus(status)) {
                    String location = response.headers().firstValue("Location").orElse(null);
                    if (location == null || location.isBlank()) {
                        throw new IllegalStateException("Hugging Face download redirect missing Location header");
                    }
                    URI resolved = currentUri.resolve(location);
                    currentUri = HuggingFaceHubValidation.validateExternalHttpsUri(
                            resolved.toString(), "download redirect URL");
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
}
