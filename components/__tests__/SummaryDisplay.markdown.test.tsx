import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, beforeEach, expect, vi } from 'vitest';
import { AppContext } from '../../context/AppContext';
import SummaryDisplay from '../SummaryDisplay';

// Only the fields SummaryDisplay reads. The real provider fetches on mount,
// which a component test should not do.
const contextValue: any = {
  queryId: 'query-1',
  user: { id: 'user-1', email: 'analyst@example.com' },
  currentRunPrompt: 'GLP-1 market in obesity',
  summary: '',
  agents: [],
};

const props = {
  onDownloadPdf: () => {},
  onExportExcel: () => {},
  onExportPpt: () => {},
  isReportReady: true,
  isDownloadingPdf: false,
  isExportingExcel: false,
  isExportingPpt: false,
};

describe('SummaryDisplay markdown', () => {
  beforeEach(() => {
    // Bookmark and share lookups run on mount; nothing is connected here.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
  });

  it('renders the report as markdown after the parser chunk loads', async () => {
    render(
      <AppContext.Provider value={contextValue}>
        <SummaryDisplay summary={'# Trial readout\n\n**Semaglutide** leads the class.'} {...props} />
      </AppContext.Provider>
    );

    const heading = await screen.findByRole('heading', { level: 1, name: 'Trial readout' });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText('Semaglutide').tagName).toBe('STRONG');
  });
});
