import './styles/fonts.css';
import './styles/index.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AppProvider } from './context/AppContext';
import { QueryLimitProvider } from './context/QueryLimitContext';
import { ThemeProvider } from './context/ThemeContext';
import { VoiceAssistantProvider } from './context/VoiceAssistantContext';
import ErrorBoundary from './components/ErrorBoundary';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
        <ThemeProvider>
          <VoiceAssistantProvider>
            <QueryLimitProvider>
              <AppProvider>
                <App />
              </AppProvider>
            </QueryLimitProvider>
          </VoiceAssistantProvider>
        </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
