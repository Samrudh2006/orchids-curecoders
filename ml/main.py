from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
import cv2
import numpy as np
import io
import json
import os
import joblib
import pandas as pd
import torch
from models.train_pill_cnn import PillClassifierCNN

app = FastAPI(title="CureCoders ML Engine")

# Load models on startup
clinical_predictor = None
pill_cnn_model = None

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

@app.on_event("startup")
async def load_models():
    global clinical_predictor, pill_cnn_model
    
    # Load Scikit-Learn Model
    try:
        clinical_path = os.path.join(BASE_DIR, 'models', 'clinical_predictor.joblib')
        if os.path.exists(clinical_path):
            clinical_predictor = joblib.load(clinical_path)
            print("Successfully loaded Clinical Predictor Model")
    except Exception as e:
        print(f"Failed to load Clinical Predictor: {e}")

    # Load PyTorch Model
    try:
        cnn_path = os.path.join(BASE_DIR, 'models', 'pill_cnn.pth')
        if os.path.exists(cnn_path):
            pill_cnn_model = PillClassifierCNN(num_classes=5)
            pill_cnn_model.load_state_dict(torch.load(cnn_path))
            pill_cnn_model.eval()
            print("Successfully loaded Pill CNN Model")
    except Exception as e:
        print(f"Failed to load Pill CNN: {e}")

# Allow requests from the Vite frontend and Vercel backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict this to the Vercel domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {
        "status": "ML Engine is running",
        "models_loaded": {
            "clinical_predictor": clinical_predictor is not None,
            "pill_cnn": pill_cnn_model is not None
        }
    }

@app.post("/api/identify-pill")
async def identify_pill(file: UploadFile = File(...)):
    """
    Receives an image of a pill, preprocesses it with OpenCV,
    and passes it through a PyTorch CNN to identify the drug.
    """
    try:
        # Read image file into memory
        contents = await file.read()
        nparr = np.frombuffer(contents, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        
        # --- OpenCV Preprocessing ---
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        edges = cv2.Canny(blurred, 50, 150)
        contours, _ = cv2.findContours(edges.copy(), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        pill_found = len(contours) > 0
        prediction_text = "Unknown Drug (Model not trained)"
        confidence_score = 0.0
        
        # If PyTorch model is loaded, run inference
        if pill_cnn_model and pill_found:
            # Resize image for the CNN (assuming 64x64 for this example)
            resized = cv2.resize(gray, (64, 64))
            tensor = torch.tensor(resized, dtype=torch.float32).unsqueeze(0).unsqueeze(0) # Shape: (1, 1, 64, 64)
            
            with torch.no_grad():
                output = pill_cnn_model(tensor)
                probabilities = torch.nn.functional.softmax(output, dim=1)
                confidence, predicted_class = torch.max(probabilities, 1)
                
                drug_classes = ["Aspirin", "Ibuprofen", "Amoxicillin", "Lisinopril", "Metformin"]
                predicted_index = predicted_class.item()
                if predicted_index < len(drug_classes):
                    prediction_text = drug_classes[predicted_index]
                    confidence_score = round(confidence.item() * 100, 2)
        
        return {
            "status": "success",
            "message": "Pill image processed",
            "opencv_contours_found": len(contours),
            "prediction": prediction_text,
            "confidence": confidence_score
        }
    except Exception as e:
        return {"status": "error", "message": str(e)}

@app.post("/api/predict-trial")
async def predict_trial(
    trial_phase: str = Form(...),
    patient_count: int = Form(...),
    drug_type: str = Form(...)
):
    """
    Uses a scikit-learn regression model to predict the success rate
    of a clinical trial based on historical data.
    """
    try:
        simulated_score = 65.0
        message = "Model inference simulated (Model not trained)"
        
        if clinical_predictor:
            # Create a dataframe matching the training input schema
            input_df = pd.DataFrame([{
                'trial_phase': trial_phase,
                'patient_count': patient_count,
                'drug_type': drug_type
            }])
            prediction = clinical_predictor.predict(input_df)[0]
            simulated_score = round(prediction, 2)
            message = "Prediction from Scikit-Learn Model"
        else:
            # Mocking the prediction if model isn't loaded
            if trial_phase == "Phase 3" and patient_count > 1000:
                simulated_score += 20.0
            
        return {
            "status": "success",
            "predicted_success_rate": simulated_score,
            "message": message
        }
    except Exception as e:
        return {"status": "error", "message": str(e)}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
