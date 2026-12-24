import torch
import torch.nn as nn
import torch.optim as optim
import os

class PillClassifierCNN(nn.Module):
    def __init__(self, num_classes=5):
        super(PillClassifierCNN, self).__init__()
        self.conv_layer = nn.Sequential(
            nn.Conv2d(1, 32, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.MaxPool2d(2),
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.MaxPool2d(2)
        )
        self.fc_layer = nn.Sequential(
            nn.Linear(64 * 32 * 32, 128),
            nn.ReLU(),
            nn.Linear(128, num_classes)
        )

    def forward(self, x):
        x = self.conv_layer(x)
        x = x.view(x.size(0), -1)
        x = self.fc_layer(x)
        return x

def train_and_save_model():
    print("Initializing CNN Model...")
    model = PillClassifierCNN(num_classes=5)
    
    # In a real scenario, you would load your NIH dataset here
    # dataset = PillDataset(...)
    # dataloader = DataLoader(...)
    
    print("Skipping actual training (requires dataset). Saving initialized weights...")
    
    # Save the model state dictionary
    save_path = os.path.join(os.path.dirname(__file__), 'pill_cnn.pth')
    torch.save(model.state_dict(), save_path)
    
    print(f"Model successfully saved to {save_path}")

if __name__ == "__main__":
    train_and_save_model()
