package com.example.expensetracker.infrastructure.health;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.fallback.ResilientRoutingDataSource;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringBootVersion;
import org.springframework.core.SpringVersion;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.lang.management.ManagementFactory;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Unauthenticated liveness, readiness, and runtime stack health probe controller.
 *
 * <p>Rate-limits database-backed and architecture endpoints, constructor-injects database mode and
 * an optional UTC {@link Clock}, guards against null framework version lookups, coarsens public
 * patch metadata, and emits {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff}.</p>
 */
@RestController
@RequestMapping("/api/health")
@Tag(name = "Health", description = "System liveness, readiness, and runtime stack diagnostics.")
@Slf4j
public class HealthController {

    private static final String DEFAULT_DATABASE_MODE = "PRIMARY";
    private static final String FALLBACK_BOOT_VERSION = "4.2";
    private static final String FALLBACK_SPRING_VERSION = "7.1";

    private final JdbcTemplate jdbcTemplate;
    private final FallbackRecoveryCoordinator fallbackCoordinator;
    private final String databaseMode;
    private final Clock clock;

    @Autowired
    public HealthController(
            JdbcTemplate jdbcTemplate,
            @Autowired(required = false) FallbackRecoveryCoordinator fallbackCoordinator,
            @Value("${app.database.mode:PRIMARY}") String databaseMode,
            ObjectProvider<Clock> clockProvider) {
        this.jdbcTemplate = jdbcTemplate;
        this.fallbackCoordinator = fallbackCoordinator;
        this.databaseMode = normalizeDatabaseMode(databaseMode);
        this.clock = clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC();
    }

    public HealthController(JdbcTemplate jdbcTemplate) {
        this(jdbcTemplate, null, DEFAULT_DATABASE_MODE, null);
    }

    /** Handles HTTP GET requests to get health. */
    @Operation(summary = "Get system health status",
            description = "Checks database connectivity, JVM memory, and process uptime.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Database is reachable and application is healthy"),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "503", description = "Database connectivity check failed")
    })
    @SecurityRequirements
    @RateLimited(key = "health-check", maxRequests = 60)
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getHealth() {
        Map<String, Object> statusMap = new LinkedHashMap<>();
        long uptime = ManagementFactory.getRuntimeMXBean().getUptime();
        statusMap.put("uptimeMs", uptime);

        Runtime runtime = Runtime.getRuntime();
        Map<String, Object> memoryMap = new LinkedHashMap<>();
        memoryMap.put("totalMemoryBytes", runtime.totalMemory());
        memoryMap.put("freeMemoryBytes", runtime.freeMemory());
        memoryMap.put("maxMemoryBytes", runtime.maxMemory());
        statusMap.put("memory", memoryMap);

        boolean dbUp = false;
        try {
            //noinspection SqlNoDataSourceInspection
            Integer result = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            dbUp = result != null && result == 1;
        } catch (Exception ex) {
            log.error("Database health check probe failed: {}", ex.getMessage());
        }

        if (dbUp) {
            log.debug("System health check probe passed: UP, uptimeMs={}", uptime);
            statusMap.put("status", "UP");
            statusMap.put("database", "UP");
            String effectiveMode = resolveEffectiveDatabaseMode();
            statusMap.put("databaseMode", effectiveMode);
            if (!DEFAULT_DATABASE_MODE.equalsIgnoreCase(effectiveMode)) {
                statusMap.put("warning",
                        "Running in fallback mode with emergency local datastore. Primary database is currently unreachable.");
                statusMap.put("message", "Primary database unavailable; serving the emergency fallback.");
            }
            return noStoreResponse(HttpStatus.OK, statusMap);
        }

        statusMap.put("status", "DOWN");
        statusMap.put("database", "DOWN");
        statusMap.put("message", "Database service is unavailable.");
        return noStoreResponse(HttpStatus.SERVICE_UNAVAILABLE, statusMap);
    }

    /** Handles HTTP GET {@code /live} to liveness. */
    @Operation(summary = "Liveness probe",
            description = "Checks whether the service process is running and responsive.")
    @ApiResponse(responseCode = "200", description = "Service process is live")
    @SecurityRequirements
    @GetMapping(value = "/live", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> liveness() {
        Map<String, Object> statusMap = new LinkedHashMap<>();
        statusMap.put("status", "UP");
        statusMap.put("timestamp", clock.instant().toEpochMilli());
        return noStoreResponse(HttpStatus.OK, statusMap);
    }

    /** Handles HTTP GET {@code /ready} to readiness. */
    @Operation(summary = "Readiness probe",
            description = "Verifies database connectivity before accepting traffic.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Service is ready to accept traffic"),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "503", description = "Database is not ready")
    })
    @SecurityRequirements
    @RateLimited(key = "health-ready", maxRequests = 60)
    @GetMapping(value = "/ready", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> readiness() {
        return getHealth();
    }

    /** Handles HTTP GET {@code /architecture} to get architecture. */
    @Operation(summary = "Get runtime stack summary",
            description = "Returns high-level runtime and framework version metadata.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Architecture summary returned"),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @RateLimited(key = "health-architecture", maxRequests = 30)
    @GetMapping(value = "/architecture", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> getArchitecture() {
        Map<String, Object> arch = new LinkedHashMap<>();
        String springBootVer = coarsenMajorMinor(SpringBootVersion.getVersion(), FALLBACK_BOOT_VERSION);
        String springVer = coarsenMajorMinor(SpringVersion.getVersion(), FALLBACK_SPRING_VERSION);
        String rawJavaVer = System.getProperty("java.version", "27");
        String javaMajor = extractMajor(rawJavaVer, "27");
        String javaVer = coarsenMajorMinor(rawJavaVer, javaMajor);

        arch.put("springBootVersion", springBootVer);
        arch.put("springVersion", springVer);
        arch.put("javaVersion", javaVer);
        arch.put("javaMajor", javaMajor);
        arch.put("backendStack", String.format(Locale.ROOT, "Spring Boot %s (Java %s)", springBootVer, javaMajor));
        arch.put("apachePoiVersion", "6.0.0");
        arch.put("virtualThreads", true);
        arch.put("frontendStack", "Modern Web ES6+ • Tesseract WebAssembly • PWA");
        arch.put("mobileStack", "React Native 0.88 (Expo SDK 58 • React 19.3)");

        return noStoreResponse(HttpStatus.OK, arch);
    }

    private String resolveEffectiveDatabaseMode() {
        if (fallbackCoordinator != null && fallbackCoordinator.isActive()) {
            ResilientRoutingDataSource.Mode mode = fallbackCoordinator.mode();
            if (mode != null) {
                return mode.name();
            }
        }
        return databaseMode;
    }

    private static String normalizeDatabaseMode(String rawMode) {
        return (rawMode == null || rawMode.isBlank()) ? DEFAULT_DATABASE_MODE : rawMode.trim();
    }

    private static String extractMajor(String version, String fallback) {
        if (version == null || version.isBlank()) {
            return fallback;
        }
        String[] parts = version.trim().split("[^0-9]+");
        return (parts.length > 0 && !parts[0].isEmpty()) ? parts[0] : fallback;
    }

    private static String coarsenMajorMinor(String version, String fallback) {
        if (version == null || version.isBlank()) {
            return fallback;
        }
        String cleaned = version.trim();
        int plus = cleaned.indexOf('+');
        if (plus >= 0) {
            cleaned = cleaned.substring(0, plus);
        }
        String[] parts = cleaned.split("\\.");
        if (parts.length >= 2 && !parts[0].isEmpty() && !parts[1].isEmpty()) {
            return parts[0] + "." + parts[1];
        }
        return !parts[0].isEmpty() ? parts[0] : fallback;
    }

    private static ResponseEntity<Map<String, Object>> noStoreResponse(
            HttpStatus status, Map<String, Object> body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .body(body);
    }
}
