import json
from pathlib import Path
from datetime import datetime, timezone

import joblib
import sklearn

from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, accuracy_score, f1_score

from train_severity_model_v5 import (
    EXTRA, features, expand_training
)

from train_severity_model_v4 import (
    load_dataset, prepare_dataset,
    create_three_way_split, CLASSES
)

from severity_model import SeverityClassificationEngine

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "severity_model_v6_candidate.joblib"

CONTEXTS = {
    "LOW": [
        "all health probes returned successful responses",
        "startup completed with zero detected faults",
        "service endpoints are healthy and responsive",
        "no exceptions occurred during initialization",
        "database transactions completed without failures",
        "all scheduled tasks finished normally",
        "system operating within normal thresholds",
        "network connectivity checks passed",
        "no abnormal activity observed",
        "all components operational",
        "service availability confirmed",
        "request processing completed normally",
        "no unsuccessful transactions recorded",
        "storage health checks passed",
        "application recovered and checks are healthy",
        "all workers processing jobs normally",
        "no active incidents detected",
        "database replication synchronized",
        "connection restored without further errors",
        "authentication completed without exceptions",
    ],
    "MEDIUM": [
        "storage consumption approaching advisory limit",
        "disk utilization exceeded advisory threshold",
        "cpu usage temporarily above normal range",
        "memory consumption nearing warning limit",
        "response time elevated but requests succeeding",
        "queue backlog increasing slowly",
        "certificate approaching renewal deadline",
        "occasional retries required before success",
        "network throughput temporarily reduced",
        "database queries slower than baseline",
        "resource utilization warning issued",
        "service remains available with reduced performance",
        "temporary packet loss observed",
        "background processing delayed but operational",
        "storage capacity warning without write failures",
        "connection recovered after a single retry",
        "cache performance below expected baseline",
        "some requests delayed during peak traffic",
        "thread pool approaching capacity",
        "disk space low but application operational",
    ],
    "HIGH": [
        "worker tasks repeatedly failing despite retries",
        "document upload endpoint no longer operational",
        "scheduled processing exhausted retry attempts",
        "individual application service stopped responding",
        "file storage requests consistently unsuccessful",
        "background worker unable to complete assigned tasks",
        "image processing service stopped accepting requests",
        "database writes failing across consecutive attempts",
        "checkout endpoint persistently returning server errors",
        "notification delivery service completely unavailable",
        "one application component has stopped functioning",
        "persistent failure of report generation service",
        "message processing repeatedly unsuccessful",
        "application dependency refusing every connection",
        "scheduled tasks permanently failing after retry limit",
        "storage service unable to accept uploaded documents",
        "authentication endpoint consistently returning errors",
        "database connection pool unable to allocate connections",
        "application requests failing despite automatic recovery",
        "payment processing component unavailable",
    ],
    "CRITICAL": [
        "every application component stopped functioning",
        "organization wide production infrastructure outage",
        "all customer facing systems inaccessible",
        "confirmed permanent destruction of production records",
        "primary and failover infrastructure both offline",
        "entire application fleet unable to process requests",
        "complete production environment failure",
        "confirmed compromise of confidential customer records",
        "all regional production deployments unavailable",
        "catastrophic loss of primary and backup storage",
        "platform wide outage preventing all customer access",
        "all transaction services completely stopped",
        "production data integrity irreversibly compromised",
        "total failure of primary and disaster recovery systems",
        "confirmed widespread unauthorized customer data exposure",
        "every production node stopped responding",
        "complete loss of application availability",
        "entire production network disconnected",
        "all critical business operations unavailable",
        "confirmed unrecoverable loss of customer database",
    ],
}

def make_model(name):
    if name == "LinearSVC-C1":
        classifier = LinearSVC(
            C=1.0, class_weight="balanced",
            random_state=42, max_iter=10000
        )
    elif name == "LinearSVC-C2":
        classifier = LinearSVC(
            C=2.0, class_weight="balanced",
            random_state=42, max_iter=10000
        )
    else:
        classifier = LogisticRegression(
            C=3.0, class_weight="balanced",
            random_state=42, max_iter=3000
        )

    return Pipeline([
        ("tfidf", features()),
        ("classifier", classifier)
    ])

def metrics(expected, predicted):
    return {
        "accuracy": float(accuracy_score(expected, predicted)),
        "macro_f1": float(f1_score(
            expected, predicted,
            labels=CLASSES,
            average="macro",
            zero_division=0
        )),
        "classification_report": classification_report(
            expected, predicted,
            labels=CLASSES,
            output_dict=True,
            zero_division=0
        )
    }

def main():
    if OUTPUT.exists():
        raise FileExistsError(
            "V6 candidate already exists. Preserve it first."
        )

    records = load_dataset()

    for collection in (EXTRA, CONTEXTS):
        for label, messages in collection.items():
            for message in messages:
                for application in (
                    "web-service",
                    "database-service",
                    "backend-service",
                    "customer-application"
                ):
                    records.append({
                        "application": application,
                        "message": message,
                        "severity": label,
                        "source": "SYNTHETIC_V6_CONTEXT"
                    })

    texts, labels, groups, counts, templates = (
        prepare_dataset(records)
    )

    train, validation, test = create_three_way_split(
        texts, labels, groups
    )

    assert not (
        {groups[i] for i in train}
        & {groups[i] for i in test}
    )

    assert not (
        {groups[i] for i in validation}
        & {groups[i] for i in test}
    )

    x_train, y_train = expand_training(
        texts, labels, train
    )

    x_val = [texts[i] for i in validation]
    y_val = [labels[i] for i in validation]

    x_test = [texts[i] for i in test]
    y_test = [labels[i] for i in test]

    print("Unique templates:", templates)
    print("Training records:", len(x_train))
    print("Validation records:", len(x_val))
    print("Test records:", len(x_test))

    comparison = {}

    for name in (
        "LinearSVC-C1",
        "LinearSVC-C2",
        "LogisticRegression"
    ):
        model = make_model(name)
        model.fit(x_train, y_train)

        result = metrics(y_val, model.predict(x_val))
        comparison[name] = result

        print(
            name,
            "Accuracy:", round(result["accuracy"], 4),
            "Macro F1:", round(result["macro_f1"], 4)
        )

    winner = max(
        comparison,
        key=lambda name: comparison[name]["macro_f1"]
    )

    final = make_model(winner)

    x_final, y_final = expand_training(
        texts, labels, list(train) + list(validation)
    )

    final.fit(x_final, y_final)

    test_metrics = metrics(
        y_test, final.predict(x_test)
    )

    print("\nSELECTED MODEL:", winner)
    print("Grouped accuracy:", test_metrics["accuracy"])
    print("Grouped macro F1:", test_metrics["macro_f1"])

    artifact = {
        "model": final,
        "metadata": {
            "version": 6,
            "schema_version": 3,
            "algorithm": type(
                final.named_steps["classifier"]
            ).__name__,
            "training_samples": len(x_final),
            "testing_samples": len(x_test),
            "sklearn_version": sklearn.__version__,
            "trained_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "class_distribution": dict(counts),
            "validation_metrics": test_metrics,
            "dataset_note": "Synthetic grouped evaluation"
        }
    }

    temporary = BASE / "severity_model_v6_pending.joblib"

    if temporary.exists():
        raise FileExistsError("Pending artifact already exists")

    try:
        joblib.dump(artifact, temporary)

        engine = SeverityClassificationEngine(
            model_path=temporary,
            allow_training=False
        )

        assert engine.is_trained
        assert engine.model_version == 6

        assert engine.train([])["status"] == "TRAINING_DISABLED"

        temporary.rename(OUTPUT)

    finally:
        if temporary.exists():
            temporary.unlink()

    diagnostic = [
        ("All endpoints responding normally", "LOW"),
        ("No failures detected during startup", "LOW"),
        ("Disk usage reached warning threshold", "MEDIUM"),
        ("Background jobs failing after multiple retries", "HIGH"),
        ("File upload service unavailable", "HIGH"),
        ("Database connected sucessfullyyy", "LOW"),
        ("Database connection not succesfull", "HIGH"),
        ("All production services are unreachable", "CRITICAL"),
        ("Connection established but unusually slow", "MEDIUM"),
        ("Login succeeded but all production data lost", "CRITICAL"),
        ("No errors occurred while processing the request", "LOW"),
        ("Storage warning but write operations successful", "MEDIUM"),
        ("Report generation repeatedly failing", "HIGH"),
        ("All regional services and backups offline", "CRITICAL"),
        ("Database connected but queries consistently fail", "HIGH"),
        ("Network checks completed normally", "LOW"),
    ]

    results = {}

    for version in (4, 5, 6):
        path = BASE / f"severity_model_v{version}_candidate.joblib"

        engine = SeverityClassificationEngine(
            model_path=path,
            allow_training=False
        )

        assert engine.is_trained

        expected = []
        predicted = []

        print(f"\n=== V{version} DIAGNOSTIC ===")

        for message, label in diagnostic:
            response = engine.predict(
                "IndependentEvaluation", message
            )

            actual = response.get(
                "predicted_severity", "FAILED"
            )

            expected.append(label)
            predicted.append(actual)

            print(
                "PASS" if actual == label else "FAIL",
                "|", message,
                "|", label, "->", actual
            )

        results[f"v{version}"] = metrics(
            expected, predicted
        )

        print("Accuracy:", results[f"v{version}"]["accuracy"])
        print("Macro F1:", results[f"v{version}"]["macro_f1"])

    report = {
        "candidate_grouped_test": test_metrics,
        "validation_comparison": comparison,
        "diagnostic_comparison": results
    }

    report_path = BASE / "severity_v6_evaluation.json"

    report_path.write_text(
        json.dumps(report, indent=2),
        encoding="utf-8"
    )

    print("\n=== V6 CANDIDATE COMPLETE ===")
    print("Candidate:", OUTPUT)
    print("Evaluation:", report_path)
    print("Active model NOT changed")
    print("Production NOT changed")

if __name__ == "__main__":
    main()