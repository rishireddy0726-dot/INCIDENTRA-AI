# INCIDENTRA-AI — ML Severity Classification Evaluation

## 1. Objective

Improve the existing machine-learning severity classifier to classify incident messages into four categories:

- CRITICAL
- HIGH
- MEDIUM
- LOW

The model is integrated with the existing Python FastAPI AI service.

## 2. Dataset audit

The experiments used three synthetic datasets:

| Dataset | Raw records | Source |
|---|---:|---|
| V1 | 4,800 | SYNTHETIC |
| V2 | 3,200 | SYNTHETIC_V2 |
| V4 | 640 | SYNTHETIC_V4 |

The combined V4 training input contained 8,640 raw records.

After normalization and deduplication, the V4 experiment contained:

- 1,904 unique application/template records
- 238 unique message templates
- 480 CRITICAL records
- 480 HIGH records
- 472 MEDIUM records
- 472 LOW records

All records used in these experiments are synthetic. They must not be represented as real production incidents.

## 3. Data preparation

The training pipeline:

- Normalizes message templates.
- Removes repeated application/template combinations.
- Checks for conflicting labels.
- Checks that all four severity classes are represented.
- Groups related message templates to reduce leakage between partitions.
- Uses separate training, validation and test partitions.

V4 partition sizes:

| Partition | Records |
|---|---:|
| Training | 1,136 |
| Validation | 384 |
| Testing | 384 |

## 4. Algorithms compared

Three algorithms were compared:

1. Random Forest
2. Linear Support Vector Classification (LinearSVC)
3. Logistic Regression

Validation results:

| Algorithm | Accuracy | Macro F1 |
|---|---:|---:|
| Random Forest | 85.42% | 0.8355 |
| LinearSVC | 91.67% | 0.9057 |
| Logistic Regression | 90.10% | 0.8875 |

LinearSVC was selected based on validation macro F1.

## 5. V4 independent test evaluation

The selected V4 candidate achieved:

- Accuracy: 95.57%
- Macro F1: 0.9548

Class order in the confusion matrix:

CRITICAL, HIGH, LOW, MEDIUM

Confusion matrix:

| Actual / Predicted | CRITICAL | HIGH | LOW | MEDIUM |
|---|---:|---:|---:|---:|
| CRITICAL | 96 | 0 | 0 | 0 |
| HIGH | 8 | 103 | 0 | 1 |
| LOW | 0 | 0 | 96 | 8 |
| MEDIUM | 0 | 0 | 0 | 72 |

Per-class results:

| Class | Precision | Recall | F1 |
|---|---:|---:|---:|
| CRITICAL | 0.9231 | 1.0000 | 0.9600 |
| HIGH | 1.0000 | 0.9196 | 0.9581 |
| LOW | 1.0000 | 0.9231 | 0.9600 |
| MEDIUM | 0.8889 | 1.0000 | 0.9412 |

## 6. V3 experiment

V3 used a smaller dataset and a different grouped test partition.

Its selected algorithm was Logistic Regression.

Test results:

- Accuracy: 81.25%
- Macro F1: 0.8066

V3 and V4 test scores are not a strict apples-to-apples comparison because their datasets, partition sizes and test examples differ.

## 7. Model integration

The severity model supports loading a model artifact from an explicitly configured path.

The V4 candidate artifact is:

`python-ai-service/severity_model_v4_candidate.joblib`

The V4 model uses LinearSVC.

LinearSVC decision scores are not probabilities. They must not be displayed or described as calibrated confidence values.

The existing FastAPI service was locally started with the V4 candidate through the model-path environment variable.

The active legacy model artifact was preserved.

## 8. Local integration verification

The following local checks were completed:

- V4 candidate loaded successfully.
- Model status reported version 4 and LinearSVC.
- Four severity labels were available.
- Sample predictions returned successfully.
- Frontend prediction returned HIGH for a payment-service authorization failure message.
- Incident #7 was created successfully.
- The incident retained the error message.
- AI-predicted severity was HIGH.
- Final severity was HIGH.
- Initial status was OPEN.

## 9. Limitations and future improvements

These results are based entirely on synthetic data.

Synthetic test performance does not establish real-world incident classification accuracy. Repeated scenario structures and generated message patterns may make the evaluation easier than actual production data.

Before production use:

- Collect appropriately authorized and labeled real incident records.
- Evaluate on an external, independently labeled dataset.
- Review class balance and possible dataset bias.
- Calibrate confidence only if supported by appropriate validation.
- Monitor misclassification, especially for CRITICAL incidents.
- Retrain and evaluate using a documented model-versioning process.

## 10. Deployment status

This work was tested locally.

No production deployment, GitHub push, pull request or merge was performed as part of this work.
