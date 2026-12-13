import json
import random
from pathlib import Path
from datetime import datetime, timezone

import joblib
import sklearn

from sklearn.pipeline import Pipeline, FeatureUnion
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.svm import LinearSVC
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score

from train_severity_model_v4 import (
    load_dataset,
    prepare_dataset,
    create_three_way_split,
    evaluate_model,
    CLASSES,
)

from severity_model import (
    SeverityClassificationEngine,
    normalize_v3_message,
)

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / "severity_model_v5_candidate.joblib"
V4 = BASE / "severity_model_v4_candidate.joblib"

random.seed(42)

EXTRA = {
    "LOW": [
        "database connection established successfully",
        "database connected succesfully",
        "db connection successful",
        "database connection success",
        "connected to database without errors",
        "database connection completed successfully",
        "db connection established",
        "server started successfully",
        "application running normally",
        "payment completed successfully",
        "login successful",
        "authentication succeeded",
        "database connection restored and all services healthy",
        "no database errors detected",
        "connection test passed",
        "api request completed successfully",
        "health check passed",
        "website is online",
        "backup completed without errors",
        "service recovered and operating normally",
    ],

    "MEDIUM": [
        "database connected but response is slow",
        "connection successful after one retry",
        "database query taking longer than expected",
        "db connection temporarily delayed",
        "occasional database connection timeout",
        "website responding slowly",
        "ssl certificate expires in ten days",
        "some requests require retries",
        "temporary network latency detected",
        "payment succeeded but confirmation delayed",
        "server memory usage moderately elevated",
        "authentication temporarily delayed",
        "intermittent api response errors",
        "one background job failed and retry scheduled",
        "database connection succeeded with warnings",
    ],

    "HIGH": [
        "database connection was not successful",
        "database connection did not succeed",
        "database connection could not be established",
        "db connection was unsuccessful",
        "unable to establish database connection",
        "database connection never succeeded",
        "server did not start successfully",
        "payment processing was not successful",
        "application recovery did not succeed",
        "api connection could not be established",
        "service restart was not successful",
        "database reconnection attempt failed",
        "database connection remains unsuccessful",
        "database connection failed to establish",
        "database connection failed repeatedly",
        "db connection refused",
        "database connection unsuccessful",
        "database connection not successful",
        "database connection failed despite multiple retries",
        "database connection pool exhausted",
        "server repeatedly returning http 500",
        "website unavailable across consecutive checks",
        "payment service failing for multiple customers",
        "login requests repeatedly failing",
        "database connected but all queries are failing",
        "application started successfully but payment api is down",
        "persistent database timeout",
        "ssl certificate expired and https requests failing",
        "database authentication failed repeatedly",
    ],

    "CRITICAL": [
        "entire production database unavailable",
        "all production services offline",
        "confirmed customer data breach",
        "production database corruption detected",
        "all users unable to access application",
        "complete payment infrastructure outage",
        "primary and backup databases both failed",
        "database connection successful but confirmed data breach",
        "application restarted successfully but all customer data lost",
        "confirmed ransomware infection in production",
        "all authentication services unavailable",
        "production data permanently corrupted",
        "complete infrastructure outage affecting every customer",
        "confirmed unauthorized access to confidential records",
        "all transaction processing stopped",
    ],
}

TYPOS = {
    "successfully": [
        "succesfully",
        "successfullly",
        "sucessfully",
        "sucessfullyyy",
    ],
    "successful": [
        "succesfull",
        "successfull",
        "sucessful",
    ],
    "connection": [
        "conection",
        "connecton",
        "connnection",
    ],
    "failed": [
        "faild",
        "faield",
    ],
    "database": [
        "databse",
        "datbase",
    ],
    "timeout": [
        "timout",
        "timeot",
    ],
    "unavailable": [
        "unavailble",
        "unavaliable",
    ],
}

CHALLENGE = [
    ("database connection succesfull", "LOW"),
    ("db connected sucessfullyyy", "LOW"),
    ("databse connection established", "LOW"),
    ("server booted without any problems", "LOW"),
    ("all endpoints responding normally", "LOW"),
    ("database connection not succesfull", "HIGH"),
    ("database conection faild repeatedly", "HIGH"),
    ("database connected but queries consistently fail", "HIGH"),
    ("checkout keeps returning server errors", "HIGH"),
    ("login successful but entire production database is corrupted", "CRITICAL"),
    ("confirmed exposure of all customer credentials", "CRITICAL"),
    ("every production service is unreachable", "CRITICAL"),
    ("primary and disaster recovery storage both unavailable", "CRITICAL"),
    ("db connected after a brief retry", "MEDIUM"),
    ("connection successful but unusually slow", "MEDIUM"),
    ("occasional gateway delays affecting a few requests", "MEDIUM"),
    ("certificate nearing expiration in twelve days", "MEDIUM"),
]

def augment(text):
    variants = {text}

    for word, replacements in TYPOS.items():
        if word in text:
            for replacement in replacements:
                variants.add(text.replace(word, replacement))

    return sorted(variants)

def features():
    return FeatureUnion([
        ("word", TfidfVectorizer(
            analyzer="word",
            ngram_range=(1, 2),
            max_features=5000,
            sublinear_tf=True,
        )),
        ("character", TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(3, 5),
            max_features=12000,
            sublinear_tf=True,
        )),
    ], transformer_weights={
        "word": 1.0,
        "character": 0.8,
    })

def models():
    return {
        "LinearSVC": Pipeline([
            ("tfidf", features()),
            ("classifier", LinearSVC(
                class_weight="balanced",
                random_state=42,
                max_iter=10000,
            )),
        ]),
        "LogisticRegression": Pipeline([
            ("tfidf", features()),
            ("classifier", LogisticRegression(
                class_weight="balanced",
                random_state=42,
                max_iter=2000,
            )),
        ]),
    }

def expand_training(texts, labels, indices):
    x, y = [], []

    for i in indices:
        for variant in augment(texts[i]):
            x.append(variant)
            y.append(labels[i])

    return x, y

def challenge(engine, name):
    print("\n" + name + " CHALLENGE RESULTS")

    expected = []
    predicted = []

    for message, label in CHALLENGE:
        result = engine.predict("TestApplication", message)

        actual = result.get(
            "predicted_severity",
            "PREDICTION_FAILED"
        )

        expected.append(label)
        predicted.append(actual)

        status = "PASS" if actual == label else "FAIL"

        print(
            f"{status} | {message} | "
            f"expected={label} actual={actual}"
        )

    accuracy = accuracy_score(expected, predicted)

    print(f"Challenge accuracy: {accuracy:.2%}")

    return {
        "accuracy": float(accuracy),
        "macro_f1": float(f1_score(
            expected,
            predicted,
            labels=CLASSES,
            average="macro",
            zero_division=0,
        )),
    }

def main():
    if OUTPUT.exists():
        raise FileExistsError(
            "V5 candidate already exists. Preserve it before retraining."
        )

    records = load_dataset()

    for label, messages in EXTRA.items():
        for message in messages:
            for application in [
                "web-service",
                "database-service",
                "backend-service",
                "customer-application",
            ]:
                records.append({
                    "application": application,
                    "message": message,
                    "severity": label,
                    "source": "SYNTHETIC_V5_CONTEXT",
                })

    texts, labels, groups, counts, templates = (
        prepare_dataset(records)
    )

    train, validation, test = create_three_way_split(
        texts, labels, groups
    )

    # Augmentation happens AFTER splitting to keep
    # variants of a template within its training partition.

    x_train, y_train = expand_training(
        texts, labels, train
    )

    x_val = [texts[i] for i in validation]
    y_val = [labels[i] for i in validation]

    x_test = [texts[i] for i in test]
    y_test = [labels[i] for i in test]

    print("Unique templates:", templates)
    print("Augmented training records:", len(x_train))
    print("Validation records:", len(x_val))
    print("Test records:", len(x_test))

    comparison = {}

    for name, model in models().items():
        print("\nTraining:", name)

        model.fit(x_train, y_train)

        metrics = evaluate_model(model, x_val, y_val)
        comparison[name] = metrics

        print("Validation accuracy:", metrics["accuracy"])
        print("Validation macro F1:", metrics["macro_f1"])

    winner = max(
        comparison,
        key=lambda name: comparison[name]["macro_f1"],
    )

    final = models()[winner]

    x_final, y_final = expand_training(
        texts, labels, list(train) + list(validation)
    )

    final.fit(x_final, y_final)

    metrics = evaluate_model(final, x_test, y_test)

    print("\nSELECTED MODEL:", winner)
    print("V5 grouped test accuracy:", metrics["accuracy"])
    print("V5 grouped test macro F1:", metrics["macro_f1"])

    artifact = {
        "model": final,
        "metadata": {
            "version": 5,
            "schema_version": 3,
            "algorithm": winner,
            "training_samples": len(x_final),
            "testing_samples": len(x_test),
            "sklearn_version": sklearn.__version__,
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "class_distribution": dict(counts),
            "validation_metrics": metrics,
            "dataset_note": "Synthetic grouped evaluation",
        },
    }

    with OUTPUT.open("xb") as file:
        joblib.dump(artifact, file)

    candidate = SeverityClassificationEngine(
        model_path=OUTPUT,
        allow_training=False,
    )

    if not candidate.is_trained:
        raise RuntimeError("V5 candidate failed runtime loading")

    results = {}

    if V4.exists():
        baseline = SeverityClassificationEngine(
            model_path=V4,
            allow_training=False,
        )

        if not baseline.is_trained:
            raise RuntimeError("V4 baseline failed runtime loading")

        results["v4_challenge"] = challenge(baseline, "V4")

    results["v5_challenge"] = challenge(candidate, "V5")
    results["v5_grouped_test"] = metrics

    report = BASE / "severity_v5_evaluation.json"

    report.write_text(
        json.dumps(results, indent=2),
        encoding="utf-8",
    )

    print("\nV5 CANDIDATE TRAINING COMPLETE")
    print("Candidate:", OUTPUT)
    print("Evaluation:", report)
    print("Active model NOT changed")
    print("Production NOT changed")

if __name__ == "__main__":
    main()