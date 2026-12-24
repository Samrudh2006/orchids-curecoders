# CureCoders ML engine

Model code carried over from the retired `backend_curecoders` repository. It is
not part of the Vercel build: the web app runs on Node, and this directory is a
separate Python service you run or deploy on its own.

## What is here

| File | What it does |
| --- | --- |
| `main.py` | FastAPI service with `GET /`, `POST /api/identify-pill` (image upload, OpenCV contour check, CNN classification) and `POST /api/predict-trial` (trial phase, patient count, drug type to success probability). Loads `models/pill_cnn.pth` and `models/clinical_predictor.joblib` on startup and reports which models loaded. |
| `models/train_pill_cnn.py` | `PillClassifierCNN`: two conv layers over a 1x1x64x64 greyscale input, two fully connected layers, 5 classes. |
| `models/train_clinical_predictor.py` | scikit-learn pipeline (one-hot encoder + random forest regressor) for trial success probability. |
| `requirements.txt` | Pinned Python dependencies for the service. |
| `Dockerfile` | `python:3.10-slim` image with the OpenCV system libraries, serving on port 8000. |

## What is not here

No trained weights and no dataset are committed. Both training scripts are
scaffolds:

- `train_pill_cnn.py` saves the model with its initial random weights. Point it
  at a real pill-image dataset (NIH pill images, for example) and add the
  training loop before the saved `.pth` means anything.
- `train_clinical_predictor.py` fits on six illustrative rows written inline. It
  shows the pipeline shape, not a calibrated model.

`main.py` handles a missing weight file: it logs the failure and leaves that
predictor unset instead of crashing, so a fresh checkout still starts.

## Running it

```bash
cd ml
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python models/train_pill_cnn.py          # writes models/pill_cnn.pth
python models/train_clinical_predictor.py # writes models/clinical_predictor.joblib
uvicorn main:app --host 0.0.0.0 --port 8000
```

Or build the container:

```bash
docker build -t curecoders-ml ml
docker run -p 8000:8000 curecoders-ml
```

CORS is open to any origin in `main.py`; narrow the `allow_origins` list to the
deployed web app before exposing this service publicly.
