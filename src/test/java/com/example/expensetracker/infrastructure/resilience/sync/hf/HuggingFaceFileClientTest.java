package com.example.expensetracker.infrastructure.resilience.sync.hf;


import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class HuggingFaceFileClientTest {

    @Test
    void buildsCorrectHubUrlsForSpaceDatasetAndModel() {
        assertEquals("https://huggingface.co/api/spaces/owner/app/commit/main",
                HuggingFaceFileClient.commitUrl("space", "owner/app"));
        assertEquals("https://huggingface.co/api/datasets/owner/data/commit/main",
                HuggingFaceFileClient.commitUrl("dataset", "owner/data"));
        assertEquals("https://huggingface.co/api/models/owner/model/commit/main",
                HuggingFaceFileClient.commitUrl("model", "owner/model"));

        assertEquals("https://huggingface.co/api/spaces/owner/app",
                HuggingFaceFileClient.repoMetadataUrl("space", "owner/app"));
        assertEquals("https://huggingface.co/api/datasets/owner/data",
                HuggingFaceFileClient.repoMetadataUrl("dataset", "owner/data"));
        assertEquals("https://huggingface.co/api/models/owner/model",
                HuggingFaceFileClient.repoMetadataUrl("model", "owner/model"));

        assertEquals("https://huggingface.co/spaces/owner/app/resolve/main/db/snap.enc?download=true",
                HuggingFaceFileClient.resolveUrl("space", "owner/app", "db/snap.enc"));
        assertEquals("https://huggingface.co/datasets/owner/data/resolve/main/db/snap.enc?download=true",
                HuggingFaceFileClient.resolveUrl("dataset", "owner/data", "db/snap.enc"));
        assertEquals("https://huggingface.co/owner/model/resolve/main/db/snap.enc?download=true",
                HuggingFaceFileClient.resolveUrl("model", "owner/model", "db/snap.enc"));

        assertEquals("https://huggingface.co/spaces/owner/app.git/info/lfs/objects/batch",
                HuggingFaceFileClient.lfsBatchUrl("space", "owner/app"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.apiSegment("invalid"));
    }

    @Test
    void createRepoBodyBuildsValidJson() {
        String body = HuggingFaceFileClient.createRepoBody("dataset", "my-org/my-data", true);
        assertEquals("{\"type\":\"dataset\",\"name\":\"my-data\",\"organization\":\"my-org\",\"private\":true}", body);
    }

    @Test
    void createRepoBodyOmitsOrganizationForPersonalUserNamespace() {
        String personalBody = HuggingFaceFileClient.createRepoBody(
                "dataset", "Yoge-2004/expense-tracker-db-snapshots", true, "Yoge-2004");
        assertEquals("{\"type\":\"dataset\",\"name\":\"expense-tracker-db-snapshots\",\"private\":true}", personalBody);

        String caseInsensitiveBody = HuggingFaceFileClient.createRepoBody(
                "dataset", "yoge-2004/expense-tracker-db-snapshots", true, "Yoge-2004");
        assertEquals("{\"type\":\"dataset\",\"name\":\"expense-tracker-db-snapshots\",\"private\":true}",
                caseInsensitiveBody);

        String orgBody = HuggingFaceFileClient.createRepoBody(
                "dataset", "my-org/my-data", true, "Yoge-2004");
        assertEquals("{\"type\":\"dataset\",\"name\":\"my-data\",\"organization\":\"my-org\",\"private\":true}", orgBody);
    }

    @Test
    void extractWhoamiUsernameHandlesValidAndInvalidPayloads() {
        assertEquals("Yoge-2004",
                HuggingFaceFileClient.extractWhoamiUsername("{\"name\":\"Yoge-2004\",\"type\":\"user\"}"));
        assertNull(HuggingFaceFileClient.extractWhoamiUsername("{\"type\":\"user\"}"));
        assertNull(HuggingFaceFileClient.extractWhoamiUsername("{\"name\":\"   \"}"));
        assertNull(HuggingFaceFileClient.extractWhoamiUsername("not-json"));
        assertNull(HuggingFaceFileClient.extractWhoamiUsername(null));
    }

    @Test
    void validatesRepoPathAndTokenInputs() {
        assertEquals("owner/repo-1.0", HuggingFaceFileClient.requireRepo("owner/repo-1.0"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requireRepo("../evil"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requireRepo("owner/repo\n"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requireRepo("a/" + "b".repeat(260)));

        assertEquals("database/snap.enc", HuggingFaceFileClient.requirePath("database/snap.enc"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requirePath("../secret"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requirePath("a/b?foo=bar"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requirePath("a/" + "b".repeat(520)));

        assertEquals("hf_valid_token", HuggingFaceFileClient.requireToken("hf_valid_token"));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requireToken(" "));
        assertThrows(IllegalArgumentException.class, () -> HuggingFaceFileClient.requireToken("hf_bad\r\nX-Injected: 1"));
    }

    @Test
    void validateExternalHttpsUriBlocksSsrfAndNonHttpsTargets() {
        assertEquals("https://cas-bridge.xethub.hf.co/upload/abc",
                HuggingFaceFileClient.validateExternalHttpsUri("https://cas-bridge.xethub.hf.co/upload/abc", "LFS").toString());
        assertTrue(HuggingFaceFileClient.isHuggingFaceHost("huggingface.co"));
        assertTrue(HuggingFaceFileClient.isHuggingFaceHost("cdn-lfs.huggingface.co"));
        assertFalse(HuggingFaceFileClient.isHuggingFaceHost("evil-huggingface.co"));

        for (String disallowed : new String[] {
                "http://huggingface.co/file",
                "https://user:pass@huggingface.co/file",
                "https://localhost/secret",
                "https://127.0.0.1/secret",
                "https://169.254.169.254/latest/meta-data/",
                "https://10.0.0.1/internal",
                "https://172.16.0.5/internal",
                "https://192.168.1.1/router",
                "https://[::1]/local"
        }) {
            assertThrows(IllegalArgumentException.class,
                    () -> HuggingFaceFileClient.validateExternalHttpsUri(disallowed, "LFS upload URL"),
                    "Expected disallowed URL to fail: " + disallowed);
        }
    }

    @Test
    void parseWhoamiDiagnosisDetectsScopesWithoutLeakingRawPii() {
        String writeJson = """
                {
                  "email": "private-user@example.com",
                  "auth": { "accessToken": { "role": "write" } }
                }
                """;
        assertEquals("HF_TOKEN is VALID with WRITE scope.",
                HuggingFaceFileClient.parseWhoamiDiagnosis(writeJson));

        String fineGrainedWrite = """
                {
                  "email": "private-user@example.com",
                  "auth": {
                    "accessToken": {
                      "fineGrained": {
                        "scoped": [ { "permissions": ["repo.content.write"] } ]
                      }
                    }
                  }
                }
                """;
        assertEquals("HF_TOKEN is VALID with WRITE scope.",
                HuggingFaceFileClient.parseWhoamiDiagnosis(fineGrainedWrite));

        String readJson = "{\"auth\":{\"accessToken\":{\"role\":\"read\"}}}";
        assertTrue(HuggingFaceFileClient.parseWhoamiDiagnosis(readJson).contains("READ-ONLY"));

        String customJson = "{\"email\":\"secret-owner@example.com\",\"auth\":{\"accessToken\":{\"role\":\"custom\"}}}";
        String customDiagnosis = HuggingFaceFileClient.parseWhoamiDiagnosis(customJson);
        assertFalse(customDiagnosis.contains("secret-owner@example.com"));
        assertTrue(customDiagnosis.contains("custom scope"));
    }

    @Test
    void jsonEscapeAndSha256HexWorkAsExpected(@TempDir Path tempDir) throws Exception {
        assertEquals("a\\\"b\\\\c\\n\\t\\u0007", HuggingFaceFileClient.jsonEscape("a\"b\\c\n\t\u0007"));

        Path file = tempDir.resolve("sample.bin");
        Files.writeString(file, "abc", StandardCharsets.UTF_8);
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
                HuggingFaceFileClient.sha256Hex(file));
    }

    @Test
    void uploadAndDownloadRejectInvalidInputsOffline(@TempDir Path tempDir) {
        assertThrows(IllegalArgumentException.class,
                () -> HuggingFaceFileClient.upload("space", "owner/app", "db.enc", tempDir, "hf_tok"));
        assertThrows(IllegalArgumentException.class,
                () -> HuggingFaceFileClient.upload("space", "owner/app", "db.enc", tempDir.resolve("missing"), " "));
        assertThrows(IllegalArgumentException.class,
                () -> HuggingFaceFileClient.download("space", "owner/app", "db.enc", null, "hf_tok"));
    }
}
