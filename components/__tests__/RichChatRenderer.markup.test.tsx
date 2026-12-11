import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import RichChatRenderer from '../RichChatRenderer';

// The bug this guards against: markup that reaches the page as visible text,
// so a reader sees class="..." printed on screen instead of a styled element.
describe('RichChatRenderer', () => {
  it('styles bold and inline code instead of printing their markup', () => {
    const { container } = render(
      <RichChatRenderer content={'**Market size** is `$12.4B` this year.'} />,
    );
    const text = container.textContent || '';
    expect(text).not.toMatch(/class=/);
    expect(text).not.toMatch(/\*\*/);
    expect(text).not.toMatch(/`/);
    expect(container.querySelector('strong')).not.toBeNull();
    expect(container.querySelector('code')).not.toBeNull();
    expect(text).toContain('Market size');
  });

  it('renders HTML in the model output as text, never as elements', () => {
    const { container } = render(
      <RichChatRenderer content={'<div class="leak">hi</div> <img src=x onerror=alert(1)>'} />,
    );
    // No element from the message may exist in the tree.
    expect(container.querySelector('div.leak')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    // The text is shown escaped, which is what a reader should see.
    expect(container.textContent).toContain('<div class="leak">');
  });
});
