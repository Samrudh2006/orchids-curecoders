import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, beforeEach, expect, vi } from 'vitest';
import { AppContext } from '../../context/AppContext';
import { VoiceAssistantProvider } from '../../context/VoiceAssistantContext';
import { AgentName, AgentStatus } from '../../types';
import Workspace from '../Workspace';

const voiceValue: any = {
  isEnabled: false,
  isSpeaking: false,
  toggleVoice: () => {},
  speak: () => {},
  stopSpeaking: () => {},
  speakWelcome: () => {},
  speakFeature: () => {},
  speakChartExplanation: () => {},
  announceProgress: () => {},
  celebrateDiscovery: () => {},
  speakSarvam: async () => {},
  stopSarvam: () => {},
  isSarvamSpeaking: false,
  conversationHistory: [],
  isListening: false,
  startListening: () => {},
  stopListening: () => {},
  isProcessing: false,
};

const appValue: any = {
  prompt: '',
  setPrompt: () => {},
  currentRunPrompt: 'GLP-1 market in obesity',
  agents: [
    {
      id: 'patents',
      name: AgentName.PATENTS,
      status: AgentStatus.DONE,
      result: { patents: [{ title: 'Semaglutide formulation', url: 'https://patents.google.com/patent/EP1234', expiryDate: '2031-04-02', owner: 'Novo Nordisk', ftRisk: 'Low' }] },
      data: { patents: [{ title: 'Semaglutide formulation', url: 'https://patents.google.com/patent/EP1234', expiryDate: '2031-04-02', owner: 'Novo Nordisk', ftRisk: 'Low' }] },
    },
  ],
  summary: '## Readout\n\nSemaglutide holds the class lead.',
  isOrchestrating: false,
  isReportReady: false,
  error: null,
  uploadedFile: null,
  setUploadedFile: () => {},
  searchHistory: [],
  runMasterAgent: () => {},
  chatHistory: [],
  isChatting: false,
  sendChatMessage: () => {},
  queryId: 'query-1',
  token: null,
  user: { email: 'analyst@example.com' },
  login: () => {},
  logout: () => {},
  loadSearchHistory: () => {},
};

describe('Workspace results', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
  });

  it('renders the dashboard for a finished run, loading it on demand', async () => {
    render(
      <VoiceAssistantProvider>
        <AppContext.Provider value={appValue}>
          <Workspace />
        </AppContext.Provider>
      </VoiceAssistantProvider>
    );

    const heading = await screen.findByRole('heading', { name: 'Intelligence Dashboard' });
    expect(heading).toBeInTheDocument();
  });
});
