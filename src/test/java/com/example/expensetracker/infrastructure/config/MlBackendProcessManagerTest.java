package com.example.expensetracker.infrastructure.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MlBackendProcessManagerTest {

    @Test
    void forwardsConfiguredInternalTokenIntoPythonEnvironment() {
        MlBackendProcessManager manager =
                new MlBackendProcessManager("http://127.0.0.1:8000", "shared-internal-secret");
        Map<String, String> env = new HashMap<>();

        manager.configureProcessEnvironment(env);

        assertEquals("shared-internal-secret", env.get("EXPENSE_ML_INTERNAL_TOKEN"));
    }

    @Test
    void leavesEnvironmentUntouchedWhenInternalTokenIsBlank() {
        MlBackendProcessManager manager = new MlBackendProcessManager("http://127.0.0.1:8000", "   ");
        Map<String, String> env = new HashMap<>();

        manager.configureProcessEnvironment(env);

        assertFalse(env.containsKey("EXPENSE_ML_INTERNAL_TOKEN"));
    }

    @Test
    void scrubsSensitiveParentSecretsFromChildEnvironment() {
        MlBackendProcessManager manager = new MlBackendProcessManager("http://127.0.0.1:8000", "ml-token");
        Map<String, String> env = new HashMap<>();
        env.put("JWT_SECRET", "super-secret-jwt");
        env.put("DB_BACKUP_KEY", "backup-key");
        env.put("DATABASE_URL", "postgres://user:pass@host/db");
        env.put("PATH", "/usr/bin");

        manager.configureProcessEnvironment(env);

        assertFalse(env.containsKey("JWT_SECRET"));
        assertFalse(env.containsKey("DB_BACKUP_KEY"));
        assertFalse(env.containsKey("DATABASE_URL"));
        assertEquals("/usr/bin", env.get("PATH"));
        assertEquals("ml-token", env.get("EXPENSE_ML_INTERNAL_TOKEN"));
    }

    @Test
    void resolvesCustomPortFromConfiguredInferenceUrl() {
        MlBackendProcessManager custom = new MlBackendProcessManager("http://127.0.0.1:9123", "");
        assertEquals(9123, custom.resolveTargetPort());

        List<String> cmd = custom.buildCommand(new File("."));
        assertTrue(cmd.contains("9123"));

        MlBackendProcessManager fallback = new MlBackendProcessManager("http://127.0.0.1", "");
        assertEquals(8000, fallback.resolveTargetPort());
    }
}
