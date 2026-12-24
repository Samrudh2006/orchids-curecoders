import pandas as pd
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder
from sklearn.ensemble import RandomForestRegressor
import joblib
import os

def train_and_save_model():
    print("Generating simulated clinical trial dataset...")
    
    # In a real scenario, you would load data from a CSV or Database
    # e.g., df = pd.read_csv('clinical_trials.csv')
    
    data = {
        'trial_phase': ['Phase 1', 'Phase 2', 'Phase 3', 'Phase 1', 'Phase 2', 'Phase 3'],
        'patient_count': [50, 200, 1500, 20, 100, 800],
        'drug_type': ['Small Molecule', 'Biologic', 'Small Molecule', 'Vaccine', 'Vaccine', 'Biologic'],
        'success_probability': [15.5, 35.0, 75.5, 12.0, 40.0, 80.2]
    }
    
    df = pd.DataFrame(data)
    
    X = df[['trial_phase', 'patient_count', 'drug_type']]
    y = df['success_probability']
    
    print("Training Random Forest Regressor Pipeline...")
    
    # Create a pipeline that encodes categorical features and applies regression
    pipeline = Pipeline(steps=[
        ('preprocessor', OneHotEncoder(handle_unknown='ignore')),
        ('model', RandomForestRegressor(n_estimators=100, random_state=42))
    ])
    
    # Train the model
    pipeline.fit(X, y)
    
    # Save the pipeline
    save_path = os.path.join(os.path.dirname(__file__), 'clinical_predictor.joblib')
    joblib.dump(pipeline, save_path)
    
    print(f"Model successfully saved to {save_path}")

if __name__ == "__main__":
    train_and_save_model()
