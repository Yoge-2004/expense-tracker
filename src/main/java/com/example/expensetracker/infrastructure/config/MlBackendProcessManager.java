package com.example.expensetracker.infrastructure.config;

import com.example.expensetracker.common.config.MlInferenceProperties;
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
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * Automatically launches the Python FastAPI Machine Learning inference backend
 * when the Spring Boot application starts under development profiles.
 */
@Component
@ConditionalOnProperty(name = "ml.autostart.enabled", havingValue = "true")
public class MlBackendProcessManager implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(MlBackendProcessManager.class);
    private static final int DEFAULT_ML_PORT = 8000;
    private static final long STARTUP_HEALTH_TIMEOUT_MS = 10_000L;
    private static final long HEALTH_POLL_INTERVAL_MS = 400L;
    private static final Duration HEALTH_REQUEST_TIMEOUT = Duration.ofMillis(800);
    private static final Set<String> SENSITIVE_PARENT_ENV_KEYS = Set.of(
            "JWT_SECRET",
            "DB_BACKUP_KEY",
            "DATABASE_URL",
            "NEON_DATABASE_URL",
            "SPRING_DATASOURCE_PASSWORD",
            "MAIL_PASSWORD",
            "GOOGLE_CLIENT_SECRET",
            "ADMIN_BOOTSTRAP_PASSWORD"
    );

    private final String mlInferenceUrl;
    private final String mlInferenceToken;
    private final ReentrantLock lifecycleLock = new ReentrantLock();

    private volatile Process mlProcess;
    private volatile boolean isRunning;

    @Autowired
    public MlBackendProcessManager(MlInferenceProperties properties) {
        this(Objects.requireNonNull(properties, "MlInferenceProperties must not be null").url(), properties.token());
    }

    public MlBackendProcessManager(String mlInferenceUrl, String mlInferenceToken) {
        this.mlInferenceUrl = mlInferenceUrl;
        this.mlInferenceToken = mlInferenceToken;
    }

    @Override
    public void start() {
        lifecycleLock.lock();
        try {
            if (isRunning()) {
                return;
            }

            String safeUrl = LoggingUtils.sanitize(mlInferenceUrl);
            log.info("[MlBackendProcessManager] Checking health of ML inference service at {}...", safeUrl);
            try (HttpClient healthClient = createHealthClient()) {
                if (isMlServiceHealthy(healthClient)) {
                    log.info("[MlBackendProcessManager] Python ML backend is already active and responsive at {}. Reusing existing service.", safeUrl);
                    isRunning = true;
                    return;
                }
            }

            File mlDir = resolveMlDirectory();
            if (mlDir == null || !mlDir.exists()) {
                log.warn("[MlBackendProcessManager] ML directory could not be located. Auto-startup bypassed.");
                return;
            }

            try {
                List<String> command = buildCommand(mlDir);
                log.info("[MlBackendProcessManager] Launching Python ML backend: {} from directory {}",
                        LoggingUtils.sanitize(String.join(" ", command)),
                        LoggingUtils.sanitize(mlDir.getAbsolutePath()));

                ProcessBuilder pb = new ProcessBuilder(command);
                pb.directory(mlDir);
                configureProcessEnvironment(pb.environment());
                pb.redirectErrorStream(true);

                Process started = pb.start();
                mlProcess = started;

                // Pipe output in a background virtual thread bound to the local Process reference
                Thread.ofVirtual().name("ml-log-drainer").start(() -> drainProcessLogs(started));

                boolean healthy = waitForHealthCheck(started, STARTUP_HEALTH_TIMEOUT_MS);
                if (healthy) {
                    log.info("[MlBackendProcessManager] Python ML backend successfully started and verified healthy at {}", safeUrl);
                    isRunning = true;
                } else if (started.isAlive()) {
                    log.warn("[MlBackendProcessManager] Python ML backend process started (PID: {}) but health endpoint did not respond within timeout.", started.pid());
                    isRunning = true;
                } else {
                    log.error("[MlBackendProcessManager] Python ML backend failed to stay alive during startup.");
                    mlProcess = null;
                    isRunning = false;
                }
            } catch (Exception e) {
                log.error("[MlBackendProcessManager] Failed to start Python ML backend process: {}",
                        LoggingUtils.sanitize(e.getMessage()), e);
                isRunning = false;
            }
        } finally {
            lifecycleLock.unlock();
        }
    }

    @Override
    public void stop() {
        lifecycleLock.lock();
        try {
            Process proc = mlProcess;
            if (proc != null && proc.isAlive()) {
                log.info("[MlBackendProcessManager] Gracefully shutting down Python ML backend process (PID: {})...", proc.pid());
                try {
                    proc.destroy();
                    boolean terminated = proc.waitFor(3, TimeUnit.SECONDS);
                    if (!terminated) {
                        log.warn("[MlBackendProcessManager] Python ML backend did not terminate within 3s. Terminating forcibly.");
                        proc.destroyForcibly();
                        proc.waitFor(2, TimeUnit.SECONDS);
                    }
                } catch (InterruptedException _) {
                    Thread.currentThread().interrupt();
                    proc.destroyForcibly();
                }
            }
            mlProcess = null;
            isRunning = false;
            log.info("[MlBackendProcessManager] Python ML backend shutdown complete.");
        } finally {
            lifecycleLock.unlock();
        }
    }

    @Override
    public boolean isRunning() {
        Process proc = mlProcess;
        return isRunning && (proc == null || proc.isAlive());
    }

    @Override
    public boolean isAutoStartup() {
        return true;
    }

    @Override
    public int getPhase() {
        return Integer.MIN_VALUE + 100; // Start early during context refresh
    }

    private static void drainProcessLogs(Process process) {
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

    private static HttpClient createHealthClient() {
        return HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(HEALTH_REQUEST_TIMEOUT)
                .build();
    }

    private boolean isMlServiceHealthy(HttpClient client) {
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
    private boolean waitForHealthCheck(Process started, long timeoutMillis) {
        long timeoutNanos = TimeUnit.MILLISECONDS.toNanos(timeoutMillis);
        long startNanos = System.nanoTime();
        try (HttpClient client = createHealthClient()) {
            while (System.nanoTime() - startNanos < timeoutNanos) {
                if (isMlServiceHealthy(client)) {
                    return true;
                }
                if (started != null && !started.isAlive()) {
                    log.error("[MlBackendProcessManager] Python ML backend process exited prematurely with code {}", started.exitValue());
                    return false;
                }
                try {
                    TimeUnit.MILLISECONDS.sleep(HEALTH_POLL_INTERVAL_MS);
                } catch (InterruptedException _) {
                    Thread.currentThread().interrupt();
                    return false;
                }
            }
            return isMlServiceHealthy(client);
        }
    }

    void configureProcessEnvironment(Map<String, String> environment) {
        if (environment == null) {
            return;
        }
        environment.keySet().removeIf(key -> key != null && SENSITIVE_PARENT_ENV_KEYS.contains(key.toUpperCase(Locale.ROOT)));
        if (mlInferenceToken != null && !mlInferenceToken.isBlank()) {
            environment.put("EXPENSE_ML_INTERNAL_TOKEN", mlInferenceToken);
        }
    }

    int resolveTargetPort() {
        if (mlInferenceUrl != null && !mlInferenceUrl.isBlank()) {
            try {
                URI uri = URI.create(mlInferenceUrl.trim());
                int port = uri.getPort();
                if (port > 0 && port <= 65535) {
                    return port;
                }
            } catch (IllegalArgumentException _) {
                // Fallback to default port
            }
        }
        return DEFAULT_ML_PORT;
    }

    private File resolveMlDirectory() {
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
        if (sub.exists() && sub.isDirectory()) {
            return sub;
        }
        return null;
    }

    List<String> buildCommand(File mlDir) {
        List<String> cmd = new ArrayList<>();
        File venvUvicorn = new File(mlDir, ".venv/bin/uvicorn");
        if (venvUvicorn.exists() && venvUvicorn.canExecute()) {
            cmd.add(venvUvicorn.getAbsolutePath());
        } else {
            String uvPath = findExecutableOnPath("uv");
            if (uvPath != null) {
                cmd.add(uvPath);
                cmd.add("run");
                cmd.add("uvicorn");
            } else {
                cmd.add("python3");
                cmd.add("-m");
                cmd.add("uvicorn");
            }
        }
        cmd.add("expense_ml.api.main:app");
        cmd.add("--host");
        cmd.add("127.0.0.1");
        cmd.add("--port");
        cmd.add(String.valueOf(resolveTargetPort()));
        return cmd;
    }

    private String findExecutableOnPath(String name) {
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
        String[] commonPaths = {"/opt/uv/bin/uv", "/usr/local/bin/uv", "/usr/bin/uv"};
        for (String p : commonPaths) {
            File f = new File(p);
            if (f.exists() && f.canExecute()) {
                return f.getAbsolutePath();
            }
        }
        return null;
    }
}
