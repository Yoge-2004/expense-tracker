package com.example.expensetracker.infrastructure.resilience.sync;


import com.example.expensetracker.infrastructure.resilience.sync.failover.HuggingFaceDatabaseFailoverService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;


@ExtendWith(MockitoExtension.class)
@DisplayName("FileDbSyncServiceImpl Unit Tests")
class FileDbSyncServiceImplTest {

    @Mock
    private HuggingFaceDatabaseFailoverService failoverService;

    private FileDbSyncServiceImpl syncService;

    @BeforeEach
    void setUp() {
        syncService = new FileDbSyncServiceImpl(failoverService);
    }

    @Test
    @DisplayName("syncDbToFile: triggers failover backup and returns success status")
    void syncDbToFile_success() {
        when(failoverService.forceBackupCurrentDatabase()).thenReturn(true);
        when(failoverService.getDiagnostics()).thenReturn(Map.of("configured", true, "statusMessage", "OK"));

        Map<String, Object> result = syncService.syncDbToFile();

        assertNotNull(result);
        assertEquals("success", result.get("status"));
        assertTrue(result.get("message").toString().contains("completed successfully"));
        verify(failoverService).forceBackupCurrentDatabase();
    }

    @Test
    @DisplayName("syncDbToFile: handles backup failure cleanly and prefers lastError when present")
    void syncDbToFile_failure() {
        when(failoverService.forceBackupCurrentDatabase()).thenReturn(false);
        when(failoverService.getDiagnostics()).thenReturn(
                Map.of("configured", false, "statusMessage", "HF_TOKEN is missing or blank."));

        Map<String, Object> result = syncService.syncDbToFile();

        assertNotNull(result);
        assertEquals("error", result.get("status"));
        assertTrue(result.get("message").toString().contains("failed. Diagnosis: HF_TOKEN is missing or blank."),
                result.get("message").toString());

        when(failoverService.getDiagnostics()).thenReturn(
                Map.of("configured", true,
                        "statusMessage", "HF_TOKEN is VALID with WRITE scope.",
                        "lastError", "Skipped: the database export had 0 rows."));
        Map<String, Object> withLastError = syncService.syncDbToFile();
        assertEquals("error", withLastError.get("status"));
        assertTrue(withLastError.get("message").toString().contains("0 rows"),
                withLastError.get("message").toString());
    }

    @Test
    @DisplayName("syncFileToDb: indicates plaintext sync is disabled")
    void syncFileToDb_skipped() {
        Map<String, Object> result = syncService.syncFileToDb();

        assertNotNull(result);
        assertEquals("skipped", result.get("status"));
        assertTrue(result.get("message").toString().contains("Plaintext file-to-database sync is disabled"));
    }

    @Test
    @DisplayName("pushJsonBackupToHuggingFace: triggers failover backup and returns success status")
    void pushJsonBackupToHuggingFace_success() {
        when(failoverService.forceBackupCurrentDatabase()).thenReturn(true);

        Map<String, Object> result = syncService.pushJsonBackupToHuggingFace();

        assertNotNull(result);
        assertEquals("success", result.get("status"));
        verify(failoverService).forceBackupCurrentDatabase();
    }

    @Test
    @DisplayName("downloadJsonBackupFromHuggingFace: restores snapshot from Hugging Face and returns success")
    void downloadJsonBackupFromHuggingFace_success() {
        when(failoverService.restoreFromHuggingFace()).thenReturn(true);
        when(failoverService.getDiagnostics()).thenReturn(
                Map.of("isConfigured", true, "lastRestoredFrom", "space:Yoge-2004/expense-tracker-backend"));

        Map<String, Object> result = syncService.downloadJsonBackupFromHuggingFace();

        assertNotNull(result);
        assertEquals("success", result.get("status"));
        assertTrue(result.get("message").toString().contains("restored successfully"));
        verify(failoverService).restoreFromHuggingFace();
    }

    @Test
    @DisplayName("downloadJsonBackupFromHuggingFace: returns error with diagnosis when restore fails")
    void downloadJsonBackupFromHuggingFace_failure() {
        when(failoverService.restoreFromHuggingFace()).thenReturn(false);
        when(failoverService.getDiagnostics()).thenReturn(
                Map.of("isConfigured", true, "lastError", "No encrypted snapshot found in Hugging Face repository."));

        Map<String, Object> result = syncService.downloadJsonBackupFromHuggingFace();

        assertNotNull(result);
        assertEquals("error", result.get("status"));
        assertTrue(result.get("message").toString().contains("No encrypted snapshot found"));
        verify(failoverService).restoreFromHuggingFace();
    }

    @Test
    @DisplayName("getHuggingFaceStatus: returns the failover diagnostics untouched")
    void getHuggingFaceStatus_delegatesToDiagnostics() {
        Map<String, Object> diag = Map.of("isConfigured", true, "lastError", "none");
        when(failoverService.getDiagnostics()).thenReturn(diag);

        assertEquals(diag, syncService.getHuggingFaceStatus());
        verify(failoverService, never()).forceBackupCurrentDatabase();
    }
}
