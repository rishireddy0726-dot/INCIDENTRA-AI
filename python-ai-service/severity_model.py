from pathlib import Path
from datetime import datetime, timezone
import logging
import os
import re
import tempfile
import threading
import warnings

import joblib
import sklearn

from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import LinearSVC
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import Pipeline, FeatureUnion
from sklearn.model_selection import GroupShuffleSplit
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    accuracy_score,
    f1_score
)


MODEL_PATH = Path(__file__).with_name("severity_model.joblib")

logger = logging.getLogger("incidentra.severity")

MODEL_VERSION = 2
MODEL_SCHEMA_VERSION = 3

REQUIRED_CLASSES = {
    "LOW",
    "MEDIUM",
    "HIGH",
    "CRITICAL"
}

SORTED_CLASSES = sorted(REQUIRED_CLASSES)

MIN_TRAINING_SAMPLES = 20
MAX_TRAINING_SAMPLES = 5000

MIN_CLASS_SAMPLES = 2
MAX_SPLIT_ATTEMPTS = 50

MAX_APPLICATION_LENGTH = 120
MAX_MESSAGE_LENGTH = 5000

FEATURE_CONFIG = {
    "max_features": 500,
    "ngram_range": (1, 2),
    "sublinear_tf": True
}

CONTEXTS = [
    "during normal operating hours",
    "while processing student requests",
    "during peak application traffic",
    "after the latest service restart",
    "while handling concurrent requests",
    "during scheduled background processing",
    "after a configuration update",
    "while communicating with the database",
    "during a user session",
    "while processing an API request"
]


# =====================================================
# MESSAGE NORMALIZATION
# =====================================================

def get_message_template(message):

    message = str(message).strip()

    v2_contexts = [
        "reported by the application monitoring service",
        "observed during normal operating hours",
        "detected during peak student activity",
        "reported by the backend service",
        "observed in production environment",
        "recorded in application monitoring logs"
    ]

    for context in v2_contexts:
        suffix = " - " + context

        if message.endswith(suffix):
            return message[:-len(suffix)].strip()

    return message

# =====================================================
# SEVERITY CLASSIFICATION ENGINE
# =====================================================

def normalize_v3_message(message):
    message = str(message).strip()

    contexts = [
        "reported by the application monitoring service",
        "observed during normal operating hours",
        "detected during peak student activity",
        "reported by the backend service",
        "observed in production environment",
        "recorded in application monitoring logs",
        "during normal operating hours",
        "while processing student requests",
        "during peak application traffic",
        "after the latest service restart",
        "while handling concurrent requests",
        "during scheduled background processing",
        "after a configuration update",
        "while communicating with the database",
        "during a user session",
        "while processing an API request",
    ]

    for context in sorted(contexts, key=len, reverse=True):
        if message.lower().endswith(context.lower()):
            message = message[:-len(context)].rstrip(" -")
            break

    message = message.lower()
    message = re.sub(r"\s+", " ", message)
    message = re.sub(r"[.!?,;:]+$", "", message)

    return message.strip()

class SeverityClassificationEngine:

    def __init__(self, model_path=None, allow_training=True):

        self.model_path = Path(model_path) if model_path is not None else MODEL_PATH
        self.allow_training = allow_training
        self.model = None
        self.is_trained = False

        self.training_samples = 0
        self.model_version = None
        self.model_metadata = {}

        self._lock = threading.RLock()

        self._load_model()

    # =================================================
    # MODEL VALIDATION
    # =================================================

    @staticmethod
    def _validate_pipeline(model):

        if not isinstance(model, Pipeline):

            raise ValueError(
                "Saved severity model is not a valid Pipeline."
            )

        if "tfidf" not in model.named_steps:

            raise ValueError(
                "Saved model is missing TF-IDF."
            )

        if "classifier" not in model.named_steps:

            raise ValueError(
                "Saved model is missing its classifier."
            )

        vectorizer = model.named_steps["tfidf"]
        classifier = model.named_steps["classifier"]

        if isinstance(vectorizer, FeatureUnion):
            if not all(
                hasattr(transformer, "vocabulary_")
                for _, transformer in vectorizer.transformer_list
            ):
                raise ValueError("Combined TF-IDF features are not fitted.")

        elif not hasattr(vectorizer, "vocabulary_"):

            raise ValueError(
                "Saved TF-IDF vectorizer has not been fitted."
            )

        if not hasattr(classifier, "classes_"):

            raise ValueError(
                "Saved classifier has not been trained."
            )

        if set(classifier.classes_) != REQUIRED_CLASSES:

            raise ValueError(
                "Saved model does not contain all four severity classes."
            )

        if not hasattr(classifier, "n_features_in_"):

            raise ValueError(
                "Saved classifier has no fitted feature information."
            )

        if (
            classifier.n_features_in_
            != len(vectorizer.get_feature_names_out())
        ):

            raise ValueError(
                "Saved classifier and vectorizer dimensions differ."
            )

        return model

    # =================================================
    # MODEL LOADING
    # =================================================

    def _load_model(self):

        if not self.model_path.exists():

            logger.info(
                "No saved severity model found."
            )

            return

        try:

            with self._lock:

                saved_data = joblib.load(self.model_path)

                # V3 artifacts store metadata inside a nested dictionary.
                # Normalize that format while retaining support for older artifacts.
                if (
                    isinstance(saved_data, dict)
                    and isinstance(saved_data.get("metadata"), dict)
                ):
                    saved_data = {
                        **saved_data["metadata"],
                        "model": saved_data.get("model")
                    }

                # Support both the previous raw Pipeline format
                # and the new metadata dictionary format.

                if isinstance(saved_data, Pipeline):

                    model = self._validate_pipeline(
                        saved_data
                    )

                    metadata = {
                        "version": "LEGACY",
                        "schema_version": 0,
                        "algorithm": type(
                            model.named_steps["classifier"]
                        ).__name__,
                        "training_samples": 0,
                        "sklearn_version": None,
                        "trained_at": None,
                        "validation_metrics": {}
                    }

                    logger.warning(
                        "Loaded legacy severity model. "
                        "Training metadata is unavailable."
                    )

                elif isinstance(saved_data, dict):

                    model = self._validate_pipeline(
                        saved_data.get("model")
                    )

                    saved_sklearn_version = saved_data.get(
                        "sklearn_version"
                    )

                    if (
                        saved_sklearn_version
                        and saved_sklearn_version != sklearn.__version__
                    ):

                        warnings.warn(
                            "Severity model was trained with "
                            f"scikit-learn {saved_sklearn_version}, "
                            f"while runtime uses {sklearn.__version__}. "
                            "Compatibility should be verified.",
                            RuntimeWarning
                        )

                    metadata = {
                        "version": saved_data.get(
                            "version",
                            "UNKNOWN"
                        ),
                        "schema_version": saved_data.get(
                            "schema_version",
                            0
                        ),
                        "algorithm": saved_data.get(
                            "algorithm",
                            type(
                                model.named_steps["classifier"]
                            ).__name__
                        ),
                        "training_samples": saved_data.get(
                            "training_samples",
                            0
                        ),
                        "sklearn_version": saved_sklearn_version,
                        "trained_at": saved_data.get(
                            "trained_at"
                        ),
                        "class_distribution": saved_data.get(
                            "class_distribution",
                            {}
                        ),
                        "validation_metrics": saved_data.get(
                            "validation_metrics",
                            {}
                        )
                    }

                    if metadata["schema_version"] > MODEL_SCHEMA_VERSION:

                        raise ValueError(
                            "Saved severity model uses an "
                            "unsupported newer schema."
                        )

                else:

                    raise ValueError(
                        "Unsupported saved severity model format."
                    )

                self.model = model
                self.is_trained = True

                self.training_samples = metadata.get(
                    "training_samples",
                    0
                )

                self.model_version = metadata.get(
                    "version"
                )

                self.model_metadata = metadata

            logger.info(
                "Severity classification model loaded successfully."
            )

        except Exception:

            logger.exception(
                "Unable to load the saved severity model."
            )

            with self._lock:

                self.model = None
                self.is_trained = False
                self.training_samples = 0
                self.model_version = None
                self.model_metadata = {}

    # =================================================
    # MODEL CREATION
    # =================================================

    @staticmethod
    def _create_random_forest():

        return Pipeline([
            (
                "tfidf",
                TfidfVectorizer(
                    **FEATURE_CONFIG
                )
            ),
            (
                "classifier",
                RandomForestClassifier(
                    n_estimators=200,
                    random_state=42,
                    class_weight="balanced",
                    n_jobs=-1
                )
            )
        ])

    @staticmethod
    def _create_linear_svc():

        return Pipeline([
            (
                "tfidf",
                TfidfVectorizer(
                    **FEATURE_CONFIG
                )
            ),
            (
                "classifier",
                LinearSVC(
                    class_weight="balanced",
                    random_state=42
                )
            )
        ])

    # =================================================
    # TRAINING DATA VALIDATION
    # =================================================

    @staticmethod
    def _prepare_training_data(logs):

        if not isinstance(logs, list):

            raise ValueError(
                "Training data must be a list."
            )

        if len(logs) < MIN_TRAINING_SAMPLES:

            raise ValueError(
                f"At least {MIN_TRAINING_SAMPLES} "
                "training records are required."
            )

        if len(logs) > MAX_TRAINING_SAMPLES:

            raise ValueError(
                f"A maximum of {MAX_TRAINING_SAMPLES} "
                "training records are permitted."
            )

        texts = []
        labels = []
        groups = []

        for index, log in enumerate(logs):

            if not isinstance(log, dict):

                raise ValueError(
                    f"Training record {index} must be a dictionary."
                )

            application = log.get("application")
            message = log.get("message")
            severity = log.get("severity")

            if not isinstance(application, str):

                raise ValueError(
                    f"Application must be a string at record {index}."
                )

            if not isinstance(message, str):

                raise ValueError(
                    f"Message must be a string at record {index}."
                )

            if not isinstance(severity, str):

                raise ValueError(
                    f"Severity must be a string at record {index}."
                )

            application = application.strip()
            message = message.strip()
            severity = severity.strip().upper()

            if not application or not message:

                raise ValueError(
                    f"Application and message cannot be empty "
                    f"at record {index}."
                )

            if len(application) > MAX_APPLICATION_LENGTH:

                raise ValueError(
                    f"Application exceeds the maximum length "
                    f"at record {index}."
                )

            if len(message) > MAX_MESSAGE_LENGTH:

                raise ValueError(
                    f"Message exceeds the maximum length "
                    f"at record {index}."
                )

            if severity not in REQUIRED_CLASSES:

                raise ValueError(
                    f"Invalid severity label at record {index}: "
                    f"{severity}"
                )

            texts.append(
                f"{application} {message}"
            )

            labels.append(severity)

            # Grouping prevents variations of the same message
            # template from appearing in both training and testing.

            groups.append(
                get_message_template(message)
            )

        class_counts = {
            label: labels.count(label)
            for label in SORTED_CLASSES
        }

        if set(labels) != REQUIRED_CLASSES:

            raise ValueError(
                "Dataset must contain LOW, MEDIUM, HIGH "
                "and CRITICAL severity classes."
            )

        if min(class_counts.values()) < MIN_CLASS_SAMPLES:

            raise ValueError(
                "Each severity class needs at least "
                f"{MIN_CLASS_SAMPLES} records."
            )

        if len(set(groups)) < 4:

            raise ValueError(
                "Insufficient distinct message templates "
                "for group-based validation."
            )

        return texts, labels, groups, class_counts

    # =================================================
    # VALIDATION SPLIT
    # =================================================

    @staticmethod
    def _find_valid_split(texts, labels, groups):

        splitter = GroupShuffleSplit(
            n_splits=MAX_SPLIT_ATTEMPTS,
            test_size=0.25,
            random_state=42
        )

        best_split = None
        best_score = -1

        for train_idx, test_idx in splitter.split(
            texts,
            labels,
            groups
        ):

            y_train = [labels[i] for i in train_idx]
            y_test = [labels[i] for i in test_idx]

            if (
                set(y_train) != REQUIRED_CLASSES
                or set(y_test) != REQUIRED_CLASSES
            ):

                continue

            # Prefer splits with better class representation
            # in the smaller testing partition.

            test_counts = {
                label: y_test.count(label)
                for label in SORTED_CLASSES
            }

            score = min(test_counts.values())

            if score > best_score:

                best_score = score

                best_split = (
                    train_idx,
                    test_idx
                )

        if best_split is None:

            raise ValueError(
                "Unable to create a valid group-based split "
                "containing all four severity classes in both "
                "training and testing data. Add more independently "
                "labelled message templates for each class."
            )

        return best_split

    # =================================================
    # MODEL TRAINING
    # =================================================

    def train(self, logs):

        if not self.allow_training:
            return {
                "status": "TRAINING_DISABLED",
                "message": "Training is disabled for this read-only model.",
                "model_saved": False
            }

        if not isinstance(logs, list):

            return {
                "status": "INVALID_DATA",
                "message": "Training data must be a list.",
                "model_saved": False
            }

        if len(logs) < MIN_TRAINING_SAMPLES:

            return {
                "status": "INSUFFICIENT_DATA",
                "message": (
                    f"At least {MIN_TRAINING_SAMPLES} "
                    "training records are required."
                ),
                "samples": len(logs),
                "model_saved": False
            }

        if len(logs) > MAX_TRAINING_SAMPLES:

            return {
                "status": "INVALID_DATA",
                "message": (
                    f"A maximum of {MAX_TRAINING_SAMPLES} "
                    "training records are permitted."
                ),
                "model_saved": False
            }

        with self._lock:

            temporary_path = None

            try:

                (
                    texts,
                    labels,
                    groups,
                    class_counts
                ) = self._prepare_training_data(logs)

                train_idx, test_idx = self._find_valid_split(
                    texts,
                    labels,
                    groups
                )

                x_train = [texts[i] for i in train_idx]
                x_test = [texts[i] for i in test_idx]

                y_train = [labels[i] for i in train_idx]
                y_test = [labels[i] for i in test_idx]

                models = {
                    "Random Forest": self._create_random_forest(),
                    "LinearSVC": self._create_linear_svc()
                }

                results = {}

                for name, model in models.items():

                    model.fit(
                        x_train,
                        y_train
                    )

                    predictions = model.predict(
                        x_test
                    )

                    accuracy = accuracy_score(
                        y_test,
                        predictions
                    )

                    macro_f1 = f1_score(
                        y_test,
                        predictions,
                        labels=SORTED_CLASSES,
                        average="macro",
                        zero_division=0
                    )

                    results[name] = {
                        "accuracy": round(
                            float(accuracy),
                            4
                        ),

                        "macro_f1": round(
                            float(macro_f1),
                            4
                        ),

                        "classification_report": (
                            classification_report(
                                y_test,
                                predictions,
                                labels=SORTED_CLASSES,
                                output_dict=True,
                                zero_division=0
                            )
                        ),

                        "confusion_matrix": (
                            confusion_matrix(
                                y_test,
                                predictions,
                                labels=SORTED_CLASSES
                            ).tolist()
                        )
                    }

                # Select the algorithm using macro F1.

                best_model_name = max(
                    results,
                    key=lambda name: results[name]["macro_f1"]
                )

                best_f1 = results[best_model_name]["macro_f1"]

                # Refit the selected algorithm on ALL records.
                # The independent test split is used only for
                # evaluating algorithm selection.

                if best_model_name == "Random Forest":

                    final_model = self._create_random_forest()

                else:

                    final_model = self._create_linear_svc()

                final_model.fit(
                    texts,
                    labels
                )

                self._validate_pipeline(
                    final_model
                )

                trained_at = datetime.now(
                    timezone.utc
                ).isoformat()

                validation_metrics = {
                    "accuracy": results[best_model_name]["accuracy"],
                    "macro_f1": results[best_model_name]["macro_f1"],
                    "evaluation_method": "GroupShuffleSplit",
                    "validation_attempts": MAX_SPLIT_ATTEMPTS,
                    "selected_algorithm": best_model_name
                }

                # Versioned deployment artifact.

                model_data = {
                    "model": final_model,

                    "version": MODEL_VERSION,
                    "schema_version": MODEL_SCHEMA_VERSION,

                    "algorithm": best_model_name,

                    "training_samples": len(texts),

                    "class_distribution": class_counts,

                    "sklearn_version": sklearn.__version__,

                    "trained_at": trained_at,

                    "feature_config": FEATURE_CONFIG.copy(),

                    "validation_metrics": validation_metrics,

                    "dataset_note": (
                        "Evaluation reflects the supplied dataset. "
                        "Synthetic training data does not establish "
                        "real-world production accuracy."
                    )
                }

                fd, temporary_path = tempfile.mkstemp(
                    suffix=".joblib",
                    prefix="incidentra_severity_",
                    dir=str(self.model_path.parent)
                )

                os.close(fd)

                joblib.dump(
                    model_data,
                    temporary_path
                )

                # Verify the saved artifact before activation.

                verification_data = joblib.load(
                    temporary_path
                )

                self._validate_pipeline(
                    verification_data.get("model")
                )

                # Atomically replace the previous artifact.

                os.replace(
                    temporary_path,
                    self.model_path
                )

                temporary_path = None

                # Activate the complete-data trained model.

                self.model = final_model
                self.is_trained = True

                self.training_samples = len(texts)
                self.model_version = MODEL_VERSION

                self.model_metadata = {
                    "version": MODEL_VERSION,
                    "schema_version": MODEL_SCHEMA_VERSION,
                    "algorithm": best_model_name,
                    "training_samples": len(texts),
                    "sklearn_version": sklearn.__version__,
                    "trained_at": trained_at,
                    "class_distribution": class_counts,
                    "validation_metrics": validation_metrics
                }

                evaluation_warning = None

                if best_f1 < 0.65:

                    evaluation_warning = (
                        "The model has limited validation performance. "
                        "Improve dataset diversity and validate using "
                        "real, independently labelled application logs "
                        "before relying on production classifications."
                    )

                logger.info(
                    "Severity model successfully trained. "
                    "Selected algorithm: %s. Samples: %s.",
                    best_model_name,
                    len(texts)
                )

                return {
                    "status": "TRAINED",

                    "algorithm_comparison": results,

                    "best_model": best_model_name,

                    "selection_metric": "Macro F1-score",

                    "training_samples": len(texts),

                    "testing_samples": len(test_idx),

                    "training_templates": len(
                        set(groups[i] for i in train_idx)
                    ),

                    "testing_templates": len(
                        set(groups[i] for i in test_idx)
                    ),

                    "class_distribution": class_counts,

                    "model_saved": True,

                    "model_version": MODEL_VERSION,

                    "schema_version": MODEL_SCHEMA_VERSION,

                    "sklearn_version": sklearn.__version__,

                    "trained_at": trained_at,

                    "validation_metrics": validation_metrics,

                    "evaluation_warning": evaluation_warning,

                    "dataset_note": (
                        "Evaluation reflects the supplied dataset. "
                        "Synthetic training data does not establish "
                        "real-world production accuracy."
                    )
                }

            except (ValueError, KeyError, TypeError) as error:

                logger.exception(
                    "Severity model training failed."
                )

                return {
                    "status": "TRAINING_FAILED",
                    "message": str(error),
                    "model_saved": False
                }

            except Exception:

                logger.exception(
                    "Unexpected severity training error."
                )

                return {
                    "status": "TRAINING_FAILED",
                    "message": (
                        "An unexpected error occurred "
                        "during severity model training."
                    ),
                    "model_saved": False
                }

            finally:

                if (
                    temporary_path
                    and os.path.exists(temporary_path)
                ):

                    try:

                        os.remove(
                            temporary_path
                        )

                    except OSError:

                        logger.warning(
                            "Unable to remove temporary severity model file."
                        )

    # =================================================
    # SEVERITY PREDICTION
    # =================================================

    def predict(self, application, message):

        if not isinstance(application, str) or not isinstance(message, str):

            return {
                "status": "INVALID_INPUT",
                "message": (
                    "Application and message must be strings."
                )
            }

        application = application.strip()
        message = message.strip()

        if not application or not message:

            return {
                "status": "INVALID_INPUT",
                "message": (
                    "Application and message cannot be empty."
                )
            }

        if len(application) > MAX_APPLICATION_LENGTH:

            return {
                "status": "INVALID_INPUT",
                "message": (
                    "Application name exceeds the maximum length."
                )
            }

        if len(message) > MAX_MESSAGE_LENGTH:

            return {
                "status": "INVALID_INPUT",
                "message": (
                    "Message exceeds the maximum length."
                )
            }

        with self._lock:

            if not self.is_trained or self.model is None:

                return {
                    "status": "MODEL_NOT_TRAINED",
                    "message": (
                        "Train the severity classification model first."
                    )
                }

            try:

                try:
                    model_version_number = int(self.model_version)
                except (TypeError, ValueError):
                    model_version_number = 0

                if model_version_number >= 3:
                    model_message = normalize_v3_message(message)
                else:
                    model_message = message

                text = f"{application} {model_message}"

                prediction = self.model.predict(
                    [text]
                )[0]

                classifier = self.model.named_steps["classifier"]

                result = {
                    "status": "SUCCESS",

                    "algorithm": type(classifier).__name__,

                    "application": application,

                    "message": message,

                    "predicted_severity": str(prediction),

                    "model_version": self.model_version
                }

                # Random Forest output.
                # These probabilities are not independently calibrated.

                if hasattr(classifier, "predict_proba"):

                    probabilities = self.model.predict_proba(
                        [text]
                    )[0]

                    result["confidence"] = round(
                        float(max(probabilities)),
                        4
                    )

                    result["confidence_type"] = (
                        "Model probability; not independently calibrated."
                    )

                # LinearSVC output.
                # Decision scores must never be presented as probabilities.

                elif hasattr(classifier, "decision_function"):

                    scores = self.model.decision_function(
                        [text]
                    )[0]

                    result["decision_scores"] = {
                        str(label): round(
                            float(score),
                            4
                        )
                        for label, score in zip(
                            classifier.classes_,
                            scores
                        )
                    }

                    result["confidence_type"] = (
                        "Decision scores are not probabilities."
                    )

                return result

            except Exception:

                logger.exception(
                    "Severity classification failed."
                )

                return {
                    "status": "PREDICTION_FAILED",
                    "message": (
                        "Unable to classify the application log."
                    )
                }

    # =================================================
    # MODEL STATUS
    # =================================================

    def get_status(self):

        with self._lock:

            return {
                "algorithm": self.model_metadata.get(
                    "algorithm"
                ),

                "is_trained": self.is_trained,

                "training_samples": self.training_samples,

                "model_version": self.model_version,

                "schema_version": self.model_metadata.get(
                    "schema_version"
                ),

                "model_exists": self.model_path.exists(),

                "sklearn_version": self.model_metadata.get(
                    "sklearn_version"
                ),

                "trained_at": self.model_metadata.get(
                    "trained_at"
                ),

                "class_distribution": self.model_metadata.get(
                    "class_distribution",
                    {}
                ),

                "validation_metrics": self.model_metadata.get(
                    "validation_metrics",
                    {}
                )
            }


# =====================================================
# GLOBAL MODEL INSTANCE
# =====================================================

severity_engine = SeverityClassificationEngine()