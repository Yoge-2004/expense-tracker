package com.example.expensetracker.infrastructure.config;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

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
}
