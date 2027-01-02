package com.example.expensetracker.domain.admin.service.ml.retrain;

import com.example.expensetracker.domain.admin.config.MlRetrainingProperties;
import java.io.File;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

/**
 * Package-private builder that validates local retraining inputs and constructs a scrubbed,
 * resource-bounded {@link ProcessBuilder} for the ML retraining job.
 */
final class MlRetrainingEnvironmentBuilder {

    private MlRetrainingEnvironmentBuilder() {}

    static String validateInputs(File pythonExe, File retrainScript, int serverPort, String trainingToken) {
        if (trainingToken == null || trainingToken.isBlank()) {
            return "ML_FEEDBACK_TOKEN is not configured.";
        }
        if (pythonExe == null || pythonExe.getPath().isBlank()) {
            return "Python executable is not configured.";
        }
        if (retrainScript == null || !retrainScript.isFile()) {
            return "Retraining script does not exist or is not a file.";
        }
        if (serverPort < 1 || serverPort > 65535) {
            return "Server port must be between 1 and 65535.";
        }
        return null;
    }

    static ProcessBuilder buildProcessBuilder(
            File pythonExe,
            File retrainScript,
            int serverPort,
            String trainingToken,
            boolean forceRetrain,
            MlRetrainingProperties properties,
            List<String> secretsToRedact) {
        secretsToRedact.add(trainingToken);

        String pythonCommand = pythonExe.getParentFile() == null
                ? pythonExe.getPath()
                : pythonExe.getAbsolutePath();
        ProcessBuilder processBuilder = new ProcessBuilder(
                pythonCommand,
                retrainScript.getAbsolutePath()
        );
        File mlDirectory = new File(projectRoot(retrainScript), "ml").getAbsoluteFile();
        processBuilder.directory(mlDirectory);

        Map<String, String> environment = processBuilder.environment();
        MlRetrainingLogSupport.scrubSensitiveEnvironment(environment);

        String hfToken = environment.get("HF_TOKEN");
        if (hfToken == null || hfToken.isBlank()) {
            if (!properties.hfToken().isBlank()) {
                hfToken = properties.hfToken();
                environment.put("HF_TOKEN", hfToken);
            } else {
                environment.remove("HF_TOKEN");
                hfToken = null;
            }
        }
        if (hfToken != null && !hfToken.isBlank()) {
            secretsToRedact.add(hfToken);
        }

        environment.put("PYTHONUNBUFFERED", "1");
        environment.put("EXPENSE_ML_SKIP_SPACE_RESTART", "1");
        environment.put("EXPENSE_ML_FEEDBACK_URL", "http://127.0.0.1:" + serverPort);
        environment.put("EXPENSE_ML_FEEDBACK_TOKEN", trainingToken);
        environment.put("EXPENSE_ML_FEEDBACK_THRESHOLD", String.valueOf(properties.feedbackThreshold()));
        environment.put("EXPENSE_ML_SCHEDULED", "1");
        environment.put("EXPENSE_ML_FORCE_RETRAIN", forceRetrain ? "1" : "0");
        environment.put("EXPENSE_ML_NO_TRANSFORMER", properties.noTransformer() ? "1" : "0");
        // CPU-friendly defaults for 2-vCPU Spaces so all 5 models finish well within the 3600s timeout
        putIfBlank(environment, "EXPENSE_ML_BASELINE_MAX_ROWS", "300000");
        putIfBlank(environment, "EXPENSE_ML_MAX_MERCHANTS", "100000");
        putIfBlank(environment, "EXPENSE_ML_DUPLICATE_MAX_ROWS", "150000");
        putIfBlank(environment, "EXPENSE_ML_ANOMALY_MAX_ROWS", "150000");
        putIfBlank(environment, "EXPENSE_ML_FORECAST_MAX_ROWS", "150000");
        environment.put("HF_MODEL_REPO", properties.modelRepo());
        environment.put("HF_SPACE_REPO", properties.spaceRepo());
        environment.put("HF_SPACE_URL", properties.spaceUrl());
        putIfBlank(environment, "EXPENSE_ML_CONFIG", mlDirectory.toPath().resolve("config/datasets.yaml").toString());
        putIfBlank(environment, "EXPENSE_ML_PREPARED",
                mlDirectory.toPath().resolve("data/prepared/transactions.parquet").toString());

        Path outputDirectory = Path.of(properties.outputDirectory());
        if (!outputDirectory.isAbsolute()) {
            outputDirectory = mlDirectory.toPath().resolve(outputDirectory);
        }
        environment.put("EXPENSE_ML_OUTPUT", outputDirectory.normalize().toString());
        processBuilder.redirectErrorStream(true);
        return processBuilder;
    }

    private static File projectRoot(File retrainScript) {
        File jobsDirectory = retrainScript.getAbsoluteFile().getParentFile();
        File mlDirectory = jobsDirectory != null ? jobsDirectory.getParentFile() : null;
        File rootDirectory = mlDirectory != null ? mlDirectory.getParentFile() : null;
        return rootDirectory != null ? rootDirectory : new File(".").getAbsoluteFile();
    }

    private static void putIfBlank(Map<String, String> environment, String key, String value) {
        String configured = environment.get(key);
        if (configured == null || configured.isBlank()) {
            environment.put(key, value);
        }
    }
}
