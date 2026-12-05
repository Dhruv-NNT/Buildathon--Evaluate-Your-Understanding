# LociAI — Interactive Study Graph & Live Voice Tutor

LociAI turns study PDFs, diagrams, notes, or Google Classroom coursework into an **interactive force-directed concept graph** paired with **per-question study hints**, an **instant Gemini Live Voice Tutor**, and **calibrated mastery evaluation**:

1. **Minimal Subject-Neutral Intake**: Upload any PDF (up to 10 pages / 5 MB), attach a diagram image, or paste notes—or open **Classroom** in the top bar to sync Google Classroom coursework inside the app.
2. **Interactive Concept Graph (10–16 Nodes)**: Explore draggable circular nodes connected by labeled directed relationships (`requires`, `enables`, `produces`, `optimizes`, `contrasts_with`, `part_of`) and mastery progress rings.
3. **Floating Concept Card, 5 Questions & Hints**: Click any node to expand its definition, intuition note, connected concepts, and 5 targeted questions—each with a toggleable **Hint** button showing a 1-sentence reminder from your material.
4. **Instant Live Voice Tutor & Mastery Grading**: Click any question to launch `gemini-4-live` (`/ws/tutor`) with immediate microphone capture (plus a retry banner if blocked), then grade spoken or typed explanations via `gemini-decision-1` (`/api/classify/check`) or export everything as Markdown.

## Cloud Run Deployment

The multi-stage `Dockerfile` builds the Vite SPA and runs the full-parity Node.js Express + WebSocket server on `0.0.0.0:${PORT:-8080}`:

```bash
export PROJECT_ID=$(gcloud config get-value project)
export REGION=asia-southeast1
export SERVICE_NAME=justbuildlah-app
export REPO_NAME=justbuildlah-repo

gcloud builds submit --tag $REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME:1.0.0
gcloud run deploy $SERVICE_NAME \
  --image $REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME:1.0.0 \
  --region $REGION \
  --allow-unauthenticated \
  --set-secrets="GEMINI_API_KEY=gemini-api-key:1"
```
