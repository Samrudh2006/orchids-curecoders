import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, it, beforeEach, expect, vi } from 'vitest';
import SearchModal from '../SearchModal';
import { AppContext } from '../../context/AppContext';
import { appendBrowserHistory } from '../../services/browserHistory';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderModal(
  props: { onClose?: () => void; onSearch?: (query: string) => void; signedIn?: boolean } = {},
) {
  const onClose = props.onClose || vi.fn();
  const onSearch = props.onSearch || vi.fn();
  const user = props.signedIn === false ? null : { email: 'samrudh@example.com' };
  render(
    // Only `user` is read here; the rest of the context is not needed.
    <AppContext.Provider value={{ user } as never}>
      <MemoryRouter initialEntries={['/']}>
        <SearchModal isOpen onClose={onClose} onSearch={onSearch} />
        <LocationProbe />
      </MemoryRouter>
    </AppContext.Provider>,
  );
  return { onClose, onSearch };
}

describe('SearchModal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows recent searches when this browser has no runs yet', () => {
    localStorage.setItem(
      'curecoders_recent_searches',
      JSON.stringify(['market size', 'trial pipeline']),
    );

    renderModal({ signedIn: false });

    expect(screen.getByText(/recent searches/i)).toBeInTheDocument();
    expect(screen.getByText('market size')).toBeInTheDocument();
    expect(screen.getByText('trial pipeline')).toBeInTheDocument();
  });

  it('lists the runs this browser actually made', () => {
    appendBrowserHistory({
      prompt: 'KRAS G12C competitive landscape',
      summary: 'Summary text',
      agentCount: 3,
    });

    renderModal();

    expect(screen.getByText(/your last runs/i)).toBeInTheDocument();
    expect(screen.getByText('KRAS G12C competitive landscape')).toBeInTheDocument();
    expect(screen.queryByText(/recent searches/i)).not.toBeInTheDocument();
  });

  it('opens a matched run on the history page, filtered to that run', async () => {
    appendBrowserHistory({ prompt: 'PD-1 pricing in India', agentCount: 2 });
    const user = userEvent.setup();
    const { onClose } = renderModal();

    await user.type(screen.getByRole('combobox'), 'PD-1');
    await user.keyboard('{Enter}');

    expect(screen.getByTestId('location').textContent).toBe(
      '/history?q=PD-1%20pricing%20in%20India',
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('matches a page and opens it', async () => {
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByRole('combobox'), 'powerpoint');
    expect(screen.getByText('Reports')).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(screen.getByTestId('location').textContent).toBe('/reports');
  });

  it('asks the agents when nothing saved matches', async () => {
    const user = userEvent.setup();
    const { onSearch, onClose } = renderModal();

    const input = screen.getByRole('combobox') as HTMLInputElement;
    await user.type(input, 'diabetes market{Enter}');

    expect(onSearch).toHaveBeenCalledWith('diabetes market');
    expect(onClose).toHaveBeenCalled();
    expect(input.value).toBe('');
  });

  it('moves the selection with the arrow keys', async () => {
    appendBrowserHistory({ prompt: 'first run about patents', agentCount: 1 });
    appendBrowserHistory({ prompt: 'second run about patents', agentCount: 1 });
    const user = userEvent.setup();
    renderModal();

    await user.type(screen.getByRole('combobox'), 'patents');
    const options = screen.getAllByRole('option');
    // Two runs, the two pages that mention patents, then the ask row.
    expect(options[0]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowUp}');
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('does not offer saved runs to a signed-out visitor, whose history is behind the account wall', async () => {
    appendBrowserHistory({ prompt: 'PD-1 pricing in India', agentCount: 2 });
    const user = userEvent.setup();
    renderModal({ signedIn: false });

    expect(screen.queryByText(/your last runs/i)).not.toBeInTheDocument();

    await user.type(screen.getByRole('combobox'), 'PD-1');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain('Run AI analysis for');
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
