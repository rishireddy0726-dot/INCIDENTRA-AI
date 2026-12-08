# INCIDENTRA AI
### An Intelligent Platform for Predictive Application Monitoring, Failure Detection and Incident Management

<p align="center">
  <img src="screenshots/project-banner.png" width="100%" alt="INCIDENTRA AI Project Banner">
</p>

<p align="center">
  <b>Monitor Applications | Detect Anomalies | Predict Failures | Manage Incidents</b>
</p>

---

## 📌 Project Overview

INCIDENTRA AI is an intelligent application monitoring and incident management platform designed to help identify unusual application behaviour, anticipate potential failures and simplify incident investigation.

The platform combines a React-based frontend, a Java Spring Boot backend and a Python-based AI service to provide a centralized environment for application monitoring and incident management.

It brings together application logs, anomaly detection, failure prediction, severity classification and AI-assisted investigation within a unified dashboard.

## 🎯 Problem Statement

Modern applications generate large volumes of logs and operational information. Identifying abnormal behaviour, recognizing potential failures and investigating incidents manually can be time-consuming.

Without a centralized monitoring and incident management platform, identifying issues and understanding their potential impact becomes more difficult.

## 💡 Proposed Solution

INCIDENTRA AI provides a centralized platform that combines application monitoring with machine learning-based analysis and incident management.

The platform aims to:

- Monitor application activity through a centralized dashboard.
- Provide visibility into application logs.
- Identify unusual patterns through anomaly detection.
- Predict potential application failures.
- Classify incidents based on severity.
- Support incident investigation through AI-assisted analysis.
- Organize incidents through a centralized management interface.

## 🚀 Key Features

### 1. Overview Dashboard

Provides a centralized view of application monitoring information and system-level metrics.

<p align="center">
  <img src="screenshots/overview.png" width="95%" alt="INCIDENTRA AI Overview Dashboard">
</p>

### 2. Application Management

Provides an interface for viewing and managing applications monitored through the platform.

<p align="center">
  <img src="screenshots/applications.png" width="95%" alt="Application Management">
</p>

### 3. Live Log Monitoring

Provides visibility into application logs, helping users inspect application activity and identify relevant events.

<p align="center">
  <img src="screenshots/live-logs.png" width="95%" alt="Live Log Monitoring">
</p>

### 4. Anomaly Detection

Uses machine learning-based anomaly detection to identify unusual patterns in application-related data.

<p align="center">
  <img src="screenshots/anomalies.png" width="95%" alt="Anomaly Detection">
</p>

### 5. Failure Prediction

Provides predictive analysis to help identify potential application failures.

<p align="center">
  <img src="screenshots/predictions.png" width="95%" alt="Failure Prediction">
</p>

### 6. AI-Assisted Investigation

Supports incident investigation by presenting observations, possible root causes, application impact and recommended corrective and preventive actions.

The platform integrates Gemini-based analysis with a rule-based fallback mechanism.

<p align="center">
  <img src="screenshots/investigation.png" width="95%" alt="AI-Assisted Incident Investigation">
</p>

### 7. Incident Management

Provides a centralized interface for managing application incidents and their lifecycle.

### 8. Analytics

Provides analytical visibility into monitoring and incident-related information.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite |
| UI & Styling | Tailwind CSS, Framer Motion |
| Data Visualization | Recharts |
| Backend | Java, Spring Boot |
| Authentication | Spring Security, JWT |
| AI Service | Python, FastAPI |
| Machine Learning | Scikit-learn |
| ML Algorithms | Isolation Forest, LinearSVC |
| AI Integration | Gemini API with rule-based fallback |
| Database | PostgreSQL |
| Deployment | Render |
| Version Control | Git, GitHub |

---

## 🏗️ System Architecture

INCIDENTRA AI follows a multi-service architecture consisting of three primary application layers:

1. **Frontend:** Provides the user interface and dashboard.
2. **Java Backend:** Handles application APIs, authentication and backend operations.
3. **Python AI Service:** Supports machine learning-based analysis and AI-assisted investigation.

PostgreSQL is used for data persistence.

---

## 🧠 AI and Machine Learning

The platform incorporates machine learning and AI-assisted capabilities for application monitoring and incident analysis.

### Anomaly Detection
Uses the Isolation Forest algorithm to identify unusual patterns.

### Failure Prediction
Uses a machine learning classification approach involving LinearSVC.

### AI-Assisted Investigation
Integrates Gemini-based analysis and a rule-based fallback to support structured incident investigation.

The fallback can provide observations, possible root causes, application impact, corrective actions and preventive measures.

---

## 🌐 Live Deployment

| Component | Deployment |
|---|---|
| INCIDENTRA Frontend | https://incidentra-frontend.onrender.com |
| Java Backend | https://incidentra-ai-1.onrender.com |
| Python AI Service | https://incidentra-ai.onrender.com |
| CampusConnect | https://campusconnect-frontend-pmzs.onrender.com |

*Note: Services hosted on Render's free tier may experience cold starts.*

---

## ⚠️ Current Limitations

- Gemini API availability may vary depending on geographic restrictions.
- Rule-based fallback is used when Gemini-based investigation is unavailable.
- Free-tier deployment services may experience cold starts.

---

## 🔮 Future Enhancements

- Enhanced predictive monitoring capabilities.
- Improved AI-assisted investigation.
- Expanded analytics and reporting.
- Additional monitoring and integration capabilities.

---

## 👥 Contributors

INCIDENTRA AI was developed as a collaborative project.

24B81A3228 - Mahezabeen

24B81A3234- G Pranathi Mani Priya

24B81A3241- S. Rishi Reddy


---

<p align="center">
  <b>INCIDENTRA AI — Intelligent Monitoring. Predictive Insights. Smarter Incident Management.</b>
</p>
