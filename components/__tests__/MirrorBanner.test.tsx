import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import MirrorBanner, { LIVE_SITE } from '../MirrorBanner';

// The mirror banner is the only thing telling a visitor that they are on a
// static copy, and its link is the only way back to the live site. Both have
// to survive edits, and the rebuild script refuses to publish without them.
describe('MirrorBanner', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('says it is a static copy and links to the live site', () => {
    const { getByText, getByRole } = render(<MirrorBanner />);
    expect(getByText('This is a static copy of CureCoders.')).toBeTruthy();
    const link = getByRole('link', { name: 'Open the live site' }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(LIVE_SITE);
    expect(LIVE_SITE).toBe('https://curecoders-ai.vercel.app');
  });

  it('stays dismissed once dismissed', () => {
    const { getByText, queryByText } = render(<MirrorBanner />);
    fireEvent.click(getByText('Dismiss'));
    expect(queryByText('This is a static copy of CureCoders.')).toBeNull();
    expect(localStorage.getItem('curecoders_mirror_banner_dismissed')).toBe('1');
  });
});
