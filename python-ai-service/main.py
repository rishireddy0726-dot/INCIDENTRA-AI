import os
import re
import json
import logging

from pathlib import Path
from typing import Any

import requests
from ai_provider import get_provider_status

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, ConfigDict

from ml_engine import anomaly_engine
from severity_model import SeverityClassificationEngine, severity_engine as default_severity_engine
from knowledge_assistant import generate_answer
from incident_agent import router as incident_agent_router


# =====================================================
# APPLICATION CONFIGURATION
# =====================================================

logger = logging.getLogger("incidentra.ai")

# Optional read-only severity candidate.
# Preserve the default model unless explicitly configured.
_configured_model_path = os.getenv(
    "INCIDENTRA_SEVERITY_MODEL_PATH", ""
).strip()

severity_engine = default_severity_engine

if _configured_model_path:
    candidate_engine = SeverityClassificationEngine(
        model_path=_configured_model_path,
        allow_training=False
    )

    if candidate_engine.is_trained:
        severity_engine = candidate_engine
        logger.info("Configured severity candidate loaded.")
    else:
        logger.error(
            "Configured severity candidate unavailable. "
            "Using the default severity engine."
        )

APP_VERSION = "3.0.0"

app = FastAPI(
    title="INCIDENTRA AI Service",
    description=(
        "AI-powered Application Monitoring, "
        "Anomaly Detection and Incident Intelligence"
    ),
    version=APP_VERSION
)

app.include_router(incident_agent_router)


# =====================================================
# CONFIGURATION
# =====================================================

OLLAMA_URL = os.getenv(
    "OLLAMA_URL",
    "http://localhost:11434/api/generate"
).strip()

OLLAMA_MODEL = os.getenv(
    "OLLAMA_MODEL",
    "qwen2.5:3b"
).strip()

try:

    HEALTH_TIMEOUT = float(
        os.getenv("AI_HEALTH_TIMEOUT", "3")
    )

    if HEALTH_TIMEOUT <= 0:
        raise ValueError("Health timeout must be positive.")

except ValueError as error:

    raise RuntimeError(
        f"Invalid AI_HEALTH_TIMEOUT configuration: {error}"
    ) from error


# =====================================================
# REQUEST MODELS
# =====================================================

class LogRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True
    )

    application: str = Field(
        min_length=1,
        max_length=120
    )

    level: str = Field(
        min_length=1,
        max_length=20
    )

    message: str = Field(
        min_length=1,
        max_length=5000
    )

    failure_count: int = Field(
        default=0,
        ge=0
    )


class PredictionRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True
    )

    application: str = Field(
        min_length=1,
        max_length=120
    )

    failure_count: int = Field(
        ge=0
    )

    total_logs: int = Field(
        ge=0
    )


class KnowledgeRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True
    )

    question: str = Field(
        min_length=3,
        max_length=1000
    )


class MLTrainingRequest(BaseModel):

    logs: list[dict[str, Any]] = Field(
        min_length=10,
        max_length=5000
    )


class SeverityClassificationRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True
    )

    application: str = Field(
        min_length=1,
        max_length=120
    )

    message: str = Field(
        min_length=1,
        max_length=5000
    )


# =====================================================
# KNOWLEDGE BASE INITIALIZATION
# =====================================================

KNOWLEDGE_FILE = Path(__file__).with_name(
    "knowledge_base.json"
)


def load_knowledge_base():

    try:

        with open(
            KNOWLEDGE_FILE,
            "r",
            encoding="utf-8"
        ) as file:

            documents = json.load(file)

        if not isinstance(documents, list):

            raise ValueError(
                "Knowledge base must contain a JSON list."
            )

        valid_documents = []

        for document in documents:

            if not isinstance(document, dict):
                continue

            title = document.get("title")

            if not isinstance(title, str) or not title.strip():
                continue

            valid_documents.append(document)

        if not valid_documents:

            raise ValueError(
                "Knowledge base contains no valid documents."
            )

        logger.info(
            "Loaded %s knowledge base documents.",
            len(valid_documents)
        )

        return valid_documents

    except (
        OSError,
        json.JSONDecodeError,
        ValueError
    ) as error:

        logger.exception(
            "Knowledge base initialization failed."
        )

        raise RuntimeError(
            f"Unable to load INCIDENTRA AI knowledge base: {error}"
        ) from error


knowledge_base = load_knowledge_base()


# =====================================================
# KNOWLEDGE SEARCH CONFIGURATION
# =====================================================

STOP_WORDS = {
    "the", "is", "a", "an", "and", "or", "of",
    "to", "in", "for", "how", "what", "why",
    "can", "i", "we", "my", "our", "do", "does",
    "this", "that", "with", "on", "at", "it",
    "please", "help", "me", "about", "from",
    "should", "would", "could", "be", "are",
    "was", "were", "has", "have", "had",
    "when", "where", "which", "who"
}

MIN_KNOWLEDGE_SCORE = 2


# =====================================================
# KNOWLEDGE SEARCH HELPERS
# =====================================================

def tokenize(text: str) -> set:

    if not isinstance(text, str):
        return set()

    words = set(
        re.findall(
            r"[a-z0-9]+",
            text.lower()
        )
    )

    return words - STOP_WORDS


def extract_document_text(document: dict) -> str:

    searchable_values = []

    def collect(value):

        if isinstance(value, str):

            searchable_values.append(value)

        elif isinstance(value, list):

            for item in value:
                collect(item)

        elif isinstance(value, dict):

            for item in value.values():
                collect(item)

    for field in (
        "title",
        "category",
        "problem",
        "description",
        "causes",
        "solutions"
    ):

        collect(document.get(field, ""))

    return " ".join(searchable_values).lower()


def calculate_document_score(
    question_words: set,
    document: dict
):

    title_words = tokenize(
        str(document.get("title", ""))
    )

    category_words = tokenize(
        str(document.get("category", ""))
    )

    problem_words = tokenize(
        str(document.get("problem", ""))
    )

    description_words = tokenize(
        str(document.get("description", ""))
    )

    all_document_words = tokenize(
        extract_document_text(document)
    )

    title_matches = question_words.intersection(
        title_words
    )

    category_matches = question_words.intersection(
        category_words
    )

    problem_matches = question_words.intersection(
        problem_words
    )

    description_matches = question_words.intersection(
        description_words
    )

    all_matches = question_words.intersection(
        all_document_words
    )

    # Weighted relevance scoring

    score = (
        len(title_matches) * 4
        + len(category_matches) * 3
        + len(problem_matches) * 2
        + len(description_matches)
        + len(all_matches)
    )

    matched_keywords = sorted(all_matches)

    return score, matched_keywords


def search_knowledge_documents(question: str):

    question_words = tokenize(question)

    if not question_words:
        return []

    results = []

    for document in knowledge_base:

        score, matched_keywords = calculate_document_score(
            question_words,
            document
        )

        if score < MIN_KNOWLEDGE_SCORE:
            continue

        results.append({

            "document": document,

            "relevance_score": score,

            "matched_keywords": matched_keywords

        })

    results.sort(
        key=lambda item: (
            -item["relevance_score"],
            str(
                item["document"].get("title", "")
            ).lower()
        )
    )

    return results


# =====================================================
# MODEL STATUS HELPERS
# =====================================================

def get_component_status(component):

    try:

        status_method = getattr(
            component,
            "get_status",
            None
        )

        if not callable(status_method):

            return {
                "available": False,
                "details": "Model status method is unavailable."
            }

        result = status_method()

        if not isinstance(result, dict):

            return {
                "available": False,
                "details": "Invalid model status response."
            }

        return {
            "available": True,
            "details": result
        }

    except Exception:

        logger.exception(
            "Unable to retrieve model status."
        )

        return {
            "available": False,
            "details": "Unable to retrieve model status."
        }


def check_ollama_status():

    if not OLLAMA_URL.startswith(
        ("http://", "https://")
    ):

        return {
            "available": False,
            "model_installed": False,
            "message": "Invalid Ollama URL."
        }

    tags_url = OLLAMA_URL.rsplit(
        "/",
        1
    )[0] + "/tags"

    try:

        response = requests.get(
            tags_url,
            timeout=HEALTH_TIMEOUT
        )

        response.raise_for_status()

        result = response.json()

        models = result.get("models", [])

        if not isinstance(models, list):
            models = []

        installed_models = [
            model.get("name", "")
            for model in models
            if isinstance(model, dict)
        ]

        model_installed = any(
            name == OLLAMA_MODEL
            or name.startswith(OLLAMA_MODEL + ":")
            for name in installed_models
        )

        return {
            "available": True,
            "model_installed": model_installed,
            "model": OLLAMA_MODEL,
            "message": (
                "Ollama is reachable and the configured model is installed."
                if model_installed
                else "Ollama is reachable, but the configured model was not found."
            )
        }

    except requests.exceptions.Timeout:

        return {
            "available": False,
            "model_installed": False,
            "message": "Ollama health check timed out."
        }

    except requests.exceptions.RequestException:

        return {
            "available": False,
            "model_installed": False,
            "message": "Ollama is unavailable."
        }

    except (
        ValueError,
        AttributeError,
        TypeError
    ):

        return {
            "available": False,
            "model_installed": False,
            "message": "Ollama returned an invalid health response."
        }


# =====================================================
# HOME
# =====================================================

@app.get("/")
def home():

    return {

        "application": "INCIDENTRA AI",

        "service": "Python AI Service",

        "version": APP_VERSION,

        "status": "RUNNING"

    }


# =====================================================
# HEALTH CHECK
# =====================================================

@app.get("/health")
def health():

    anomaly_status = get_component_status(
        anomaly_engine
    )

    severity_status = get_component_status(
        severity_engine
    )

    ollama_status = get_provider_status()

    return {

        "application": "INCIDENTRA AI",

        "service": "Python AI Service",

        "version": APP_VERSION,

        "status": "RUNNING",

        "api_available": True,

        "knowledge_base": {
            "available": True,
            "documents": len(knowledge_base)
        },

        "models": {

            "anomaly_detection": anomaly_status,

            "severity_classification": severity_status

        },

        "generative_ai": ollama_status,

        "message": (
            "Python AI API is running. "
            "Individual model and generative AI availability "
            "are reported separately."
        )

    }


# =====================================================
# LOG ANALYSIS
# =====================================================

@app.post("/analyze")
def analyze_log(log: LogRequest):

    application = log.application

    level = log.level.upper()

    original_message = log.message

    message = original_message.lower()

    allowed_levels = {
        "INFO",
        "WARNING",
        "ERROR",
        "CRITICAL"
    }

    if level not in allowed_levels:

        raise HTTPException(
            status_code=400,
            detail=f"Unsupported log level: {level}"
        )

    # -------------------------------------------------
    # RULE-BASED DETECTION
    # -------------------------------------------------

    rule_anomaly = False

    rule_risk_level = "LOW"

    reason = "No suspicious activity detected."

    recommendation = (
        "Continue monitoring the application."
    )

    critical_keywords = [
        "database connection failed",
        "server down",
        "unauthorized access",
        "data breach",
        "repeated failures",
        "connection refused",
        "service unavailable",
        "payment transaction failed"
    ]

    warning_keywords = [
        "timeout",
        "failed login",
        "payment failed",
        "connection error",
        "request failed"
    ]

    if level == "CRITICAL":

        rule_anomaly = True
        rule_risk_level = "CRITICAL"
        reason = "Critical application error detected."
        recommendation = (
            "Investigate the affected service immediately."
        )

    elif log.failure_count >= 5 and not any(keyword in message for keyword in critical_keywords):

        rule_anomaly = True
        rule_risk_level = "HIGH"
        reason = (
            f"Repeated application failures detected: "
            f"{log.failure_count} failures."
        )
        recommendation = (
            "Investigate application instability immediately."
        )
    elif any(
        keyword in message
        for keyword in critical_keywords
    ):

        rule_anomaly = True

        rule_risk_level = "CRITICAL"

        reason = (
            "Potentially critical security or infrastructure issue."
        )

        recommendation = (
            "Investigate the affected service immediately."
        )

    elif level == "ERROR":

        rule_anomaly = True

        rule_risk_level = "MEDIUM"

        reason = "Application error detected."

        recommendation = (
            "Investigate the error and inspect application logs."
        )

    elif level == "WARNING" or any(
        keyword in message
        for keyword in warning_keywords
    ):

        rule_anomaly = True

        rule_risk_level = "MEDIUM"

        reason = "Potentially suspicious application activity."

        recommendation = (
            "Review the event and monitor for repeated occurrences."
        )

    # -------------------------------------------------
    # ISOLATION FOREST ANALYSIS
    # -------------------------------------------------

    try:

        ml_analysis = anomaly_engine.predict({

            "application": application,

            "level": level,

            "message": original_message

        })

        if not isinstance(ml_analysis, dict):

            raise ValueError(
                "Invalid Isolation Forest response."
            )

    except Exception as error:

        logger.exception(
            "Isolation Forest unavailable for application %s. "
            "Continuing with rule-based analysis.",
            application
        )

        ml_analysis = {
            "available": False,
            "is_anomaly": False,
            "prediction": "UNAVAILABLE",
            "error": "Isolation Forest prediction failed."
        }

    # -------------------------------------------------
    # INTERPRET ML RESULT
    # -------------------------------------------------

    ml_anomaly = False

    ml_detection_available = bool(ml_analysis.get("available", True))

    ml_prediction = ml_analysis.get(
        "prediction"
    )

    if ml_analysis.get("is_anomaly") is True:

        ml_anomaly = True

    elif ml_analysis.get("anomaly") is True:

        ml_anomaly = True

    elif isinstance(ml_prediction, str):

        ml_anomaly = (
            ml_prediction.strip().upper()
            in {"ANOMALY", "OUTLIER"}
        )

    elif isinstance(ml_prediction, (int, float)):

        ml_anomaly = ml_prediction == -1

    # -------------------------------------------------
    # COMBINED DETECTION
    # -------------------------------------------------

    anomaly = rule_anomaly or ml_anomaly

    risk_priority = {
        "LOW": 1,
        "MEDIUM": 2,
        "HIGH": 3,
        "CRITICAL": 4
    }

    risk_level = rule_risk_level

    # Escalate when ML identifies an anomaly that
    # the rule-based system did not identify.

    if ml_anomaly and not rule_anomaly:

        risk_level = "MEDIUM"

        reason = (
            "Isolation Forest identified an unusual "
            "application log pattern."
        )

        recommendation = (
            "Review the detected anomaly and compare it "
            "with normal application behaviour."
        )

    elif ml_anomaly and rule_anomaly:

        reason += (
            " Isolation Forest also identified an anomaly."
        )

    detection_sources = []

    if rule_anomaly:

        detection_sources.append(
            "RULE_BASED"
        )

    if ml_anomaly:

        detection_sources.append(
            "ISOLATION_FOREST"
        )

    if not detection_sources:

        detection_sources.append(
            "NONE"
        )

    return {

        "application": application,

        "anomaly": anomaly,

        "risk_level": risk_level,

        "reason": reason,

        "recommendation": recommendation,

        "detection_sources": detection_sources,

        "rule_analysis": {

            "anomaly": rule_anomaly,

            "risk_level": rule_risk_level

        },

        "ml_analysis": ml_analysis,

        "ml_detection": {

            "available": ml_detection_available,

            "anomaly": ml_anomaly,

            "model": "ISOLATION_FOREST"

        }

    }


# =====================================================
# APPLICATION FAILURE RISK ASSESSMENT
# =====================================================

@app.post("/predict")
def predict_failure(data: PredictionRequest):

    application = data.application

    failure_count = data.failure_count

    total_logs = data.total_logs

    if failure_count > total_logs:

        raise HTTPException(
            status_code=400,
            detail="Failure count cannot exceed total logs."
        )

    # -------------------------------------------------
    # NO HISTORICAL DATA
    # -------------------------------------------------

    if total_logs == 0:

        return {

            "application": application,

            "predicted_failure": False,

            "risk_level": "UNKNOWN",

            "failure_count": 0,

            "total_logs": 0,

            "failure_rate": 0,

            "health_score": None,

            "application_condition": "NO DATA",

            "assessment_type": "HISTORICAL_FAILURE_RATE",

            "assessment_label": "Application Failure Risk Assessment",

            "is_forecast": False,

            "reason": (
                "No application logs are available for analysis."
            ),

            "recommendation": (
                "Send application logs to INCIDENTRA AI "
                "before evaluating application health."
            )

        }

    # -------------------------------------------------
    # FAILURE RATE
    # -------------------------------------------------

    failure_percentage = round(
        (failure_count / total_logs) * 100,
        2
    )

    health_score = round(
        max(0, 100 - failure_percentage),
        2
    )

    # -------------------------------------------------
    # HISTORICAL RISK ASSESSMENT
    # -------------------------------------------------

    if failure_percentage >= 50:

        risk_level = "HIGH"

        predicted_failure = True

        reason = (
            "A critical proportion of application logs "
            "indicate failures."
        )

        recommendation = (
            "Investigate immediately. Check database connectivity, "
            "service availability and recurring application errors."
        )

    elif failure_percentage >= 20:

        risk_level = "MEDIUM"

        predicted_failure = True

        reason = (
            "The application is experiencing an elevated failure rate."
        )

        recommendation = (
            "Investigate recurring errors and monitor "
            "application performance closely."
        )

    elif failure_percentage >= 5:

        risk_level = "LOW"

        predicted_failure = False

        reason = (
            "A small proportion of application logs indicate failures."
        )

        recommendation = (
            "Monitor the application and investigate recurring errors."
        )

    else:

        risk_level = "LOW"

        predicted_failure = False

        reason = (
            "The observed failure rate is low."
        )

        recommendation = (
            "Continue normal application monitoring."
        )

    # -------------------------------------------------
    # APPLICATION CONDITION
    # -------------------------------------------------

    if health_score >= 90:

        application_condition = "EXCELLENT"

    elif health_score >= 70:

        application_condition = "GOOD"

    elif health_score >= 40:

        application_condition = "UNSTABLE"

    else:

        application_condition = "CRITICAL"

    return {

        "application": application,

        "predicted_failure": predicted_failure,

        "risk_level": risk_level,

        "failure_count": failure_count,

        "total_logs": total_logs,

        "failure_rate": failure_percentage,

        "health_score": health_score,

        "application_condition": application_condition,

        "assessment_type": "HISTORICAL_FAILURE_RATE",

        "assessment_label": "Application Failure Risk Assessment",

        "is_forecast": False,

        "reason": reason,

        "recommendation": recommendation

    }


# =====================================================
# KNOWLEDGE SEARCH
# =====================================================

@app.post("/knowledge/search")
def search_knowledge(request: KnowledgeRequest):

    results = search_knowledge_documents(
        request.question
    )

    retrieved_knowledge = results[:3]

    return {

        "question": request.question,

        "results_found": len(results),

        "retrieved_knowledge": retrieved_knowledge

    }


# =====================================================
# ISOLATION FOREST TRAINING
# =====================================================

@app.post("/ml/train")
def train_ml_model(request: MLTrainingRequest):

    # -------------------------------------------------
    # INPUT VALIDATION
    # -------------------------------------------------

    for index, log in enumerate(request.logs):

        if not isinstance(log, dict):

            raise HTTPException(
                status_code=400,
                detail=f"Training record {index} must be an object."
            )

        application = log.get("application")

        level = log.get("level")

        message = log.get("message")

        if not isinstance(application, str) or not application.strip():

            raise HTTPException(
                status_code=400,
                detail=f"Training record {index} has an invalid application."
            )

        if not isinstance(level, str) or not level.strip():

            raise HTTPException(
                status_code=400,
                detail=f"Training record {index} has an invalid log level."
            )

        if not isinstance(message, str) or not message.strip():

            raise HTTPException(
                status_code=400,
                detail=f"Training record {index} has an invalid message."
            )

        if len(application) > 120 or len(level) > 20 or len(message) > 5000:

            raise HTTPException(
                status_code=400,
                detail=f"Training record {index} exceeds permitted field lengths."
            )

    # -------------------------------------------------
    # MODEL TRAINING
    # -------------------------------------------------

    try:

        result = anomaly_engine.train(
            request.logs
        )

        if not isinstance(result, dict):

            raise ValueError(
                "Model returned an invalid training response."
            )

        return result

    except HTTPException:

        raise

    except Exception as error:

        logger.exception(
            "Isolation Forest training failed."
        )

        raise HTTPException(
            status_code=500,
            detail="Anomaly detection model training failed."
        ) from error

# =====================================================
# SEVERITY CLASSIFIER TRAINING
# =====================================================

@app.post("/ml/severity/train")
def train_severity_model(request: MLTrainingRequest):

    try:

        result = severity_engine.train(
            request.logs
        )

        if not isinstance(result, dict):
            raise ValueError(
                "Severity model returned an invalid training response."
            )

        return result

    except Exception as error:

        logger.exception(
            "Severity classification training failed."
        )

        raise HTTPException(
            status_code=500,
            detail=str(error)
        ) from error
# =====================================================
# SEVERITY CLASSIFICATION
# =====================================================

@app.post("/ml/classify")
def classify_severity(
    request: SeverityClassificationRequest
):
    try:
        result = severity_engine.predict(
            request.application,
            request.message
        )

        if not isinstance(result, dict):
            raise ValueError(
                "Severity model returned an invalid response."
            )

        message = request.message.strip()

        # Explicit CRITICAL designation takes priority.
        if re.search(r"\bCRITICAL\b", message, re.IGNORECASE):
            result["predicted_severity"] = "CRITICAL"

        return result

    except Exception as error:
        logger.exception(
            "Severity classification failed."
        )

        raise HTTPException(
            status_code=503,
            detail="Severity classification model is unavailable."
        ) from error

# =====================================================
# GENERATIVE AI KNOWLEDGE ANSWERS
# =====================================================

@app.post("/knowledge/answer")
def answer_knowledge_question(
    request: KnowledgeRequest
):

    # -------------------------------------------------
    # KNOWLEDGE RETRIEVAL
    # -------------------------------------------------

    search_results = search_knowledge_documents(
        request.question
    )

    retrieved_knowledge = search_results[:3]

    if not retrieved_knowledge:

        return {

            "question": request.question,

            "answer": (
                "I could not find sufficiently relevant information "
                "in the INCIDENTRA AI knowledge base. "
                "Try describing the application error in more detail."
            ),

            "sources": [],

            "status": "NO_RELEVANT_KNOWLEDGE"

        }

    # -------------------------------------------------
    # GENERATIVE AI RESPONSE
    # -------------------------------------------------

    try:

        answer = generate_answer(
            request.question,
            retrieved_knowledge
        )

        if not isinstance(answer, dict):

            raise ValueError(
                "Knowledge assistant returned an invalid response."
            )

        answer_status = answer.get(
            "status",
            "UNKNOWN"
        )

        if answer_status != "SUCCESS":

            logger.warning(
                "Knowledge assistant returned status: %s",
                answer_status
            )

            raise HTTPException(
                status_code=503,
                detail={
                    "message": (
                        "AI knowledge assistant could not "
                        "generate a reliable answer."
                    ),
                    "assistant_status": answer_status
                }
            )

        if not isinstance(answer.get("answer"), str):

            raise ValueError(
                "Knowledge assistant returned an invalid answer."
            )

        if not answer["answer"].strip():

            raise ValueError(
                "Knowledge assistant returned an empty answer."
            )

        return answer

    except HTTPException:

        raise

    except Exception as error:

        logger.exception(
            "Knowledge assistant failed."
        )

        raise HTTPException(
            status_code=503,
            detail="AI knowledge assistant is currently unavailable."
        ) from error
