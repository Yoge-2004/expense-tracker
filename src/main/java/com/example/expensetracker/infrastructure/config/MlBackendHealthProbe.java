package com.example.expensetracker.infrastructure.config;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import lombok.extern.slf4j.Slf4j;

/**
 * Probes the Python ML backend HTTP health endpoint, locates local ML runtime directories/executables,
 * and drains child process stdout/stderr logs.
 */
@Slf4j
final class MlBackendHealthProbe {

    private static final long HEALTH_POLL_INTERVAL_MS = 400L;
    private static final Duration HEALTH_REQUEST_TIMEOUT = Duration.ofMillis(800);

    private MlBackendHealthProbe() {
    }

    static HttpClient createHealthClient() {
        return HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(HEALTH_REQUEST_TIMEOUT)
                .build();
    }

    static boolean isMlServiceHealthy(HttpClient client, String mlInferenceUrl) {
        if (mlInferenceUrl == null || mlInferenceUrl.isBlank()) {
            return false;
        }
        try {
            int end = mlInferenceUrl.length();
            while (end > 0 && mlInferenceUrl.charAt(end - 1) == '/') {
                end--;
            }
            String baseUrl = mlInferenceUrl.substring(0, end);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/health"))
                    .timeout(HEALTH_REQUEST_TIMEOUT)
                    .GET()
                    .build();
            HttpResponse<Void> response = client.send(request, HttpResponse.BodyHandlers.discarding());
            return response.statusCode() >= 200 && response.statusCode() < 400;
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception _) {
            return false;
        }
    }

    @SuppressWarnings("BusyWait")
    static boolean waitForHealthCheck(Process started, String mlInferenceUrl, long timeoutMillis) {
        long timeoutNanos = TimeUnit.MILLISECONDS.toNanos(timeoutMillis);
        long startNanos = System.nanoTime();
        try (HttpClient client = createHealthClient()) {
            while (System.nanoTime() - startNanos < timeoutNanos) {
                if (isMlServiceHealthy(client, mlInferenceUrl)) {
                    return true;
                }
                if (started != null && !started.isAlive()) {
                    log.error("[MlBackendProcessManager] Python ML backend process exited prematurely with code {}",
                            started.exitValue());
                    return false;
                }
                try {
                    TimeUnit.MILLISECONDS.sleep(HEALTH_POLL_INTERVAL_MS);
                } catch (InterruptedException _) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }
            return isMlServiceHealthy(client, mlInferenceUrl);
        }
    }

    static void drainProcessLogs(Process process) {
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                log.debug("[python-ml] {}", LoggingUtils.sanitize(line));
            }
        } catch (Exception e) {
            log.debug("[MlBackendProcessManager] ML log drainer stopped: {}", LoggingUtils.sanitize(e.getMessage()));
        }
    }

    static File resolveMlDirectory() {
        File current = new File("ml");
        if (current.exists() && current.isDirectory()) {
            return current;
        }
        File parent = new File("../ml");
        if (parent.exists() && parent.isDirectory()) {
            return parent;
        }
        String userDir = System.getProperty("user.dir", ".");
        File sub = new File(userDir, "ml");
        return (sub.exists() && sub.isDirectory()) ? sub : null;
    }

    static String findExecutableOnPath(String name) {
        String pathEnv = System.getenv("PATH");
        if (pathEnv != null) {
            for (String dir : pathEnv.split(File.pathSeparator)) {
                if (dir.isBlank()) {
                    continue;
                }
                File file = new File(dir, name);
                if (file.exists() && file.canExecute()) {
                    return file.getAbsolutePath();
                }
            }
        }
        for (String p : new String[]{"/opt/uv/bin/uv", "/usr/local/bin/uv", "/usr/bin/uv"}) {
            File f = new File(p);
            if (f.exists() && f.canExecute()) {
                return f.getAbsolutePath();
            }
        }
        return null;
    }
}
