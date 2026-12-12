import { describe, it, expect } from 'vitest';
import { sourceQueryTerms } from '../sourceQuery.js';

// The bug: the whole question was sent to ClinicalTrials.gov as a search term,
// which returns nothing, so every natural-language run showed an empty agent.
// Measured 2026-12-12: the sentence gave 0 studies, these terms gave 5.
describe('sourceQueryTerms', () => {
  it('keeps the subject and drops the framing of a question', () => {
    expect(sourceQueryTerms('Show market size trends for GLP-1 agonists in obesity.'))
      .toBe('GLP-1 agonists obesity');
  });

  it('leaves a plain term alone', () => {
    expect(sourceQueryTerms('semaglutide')).toBe('semaglutide');
    expect(sourceQueryTerms('NCT04427501')).toBe('NCT04427501');
  });

  it('keeps both sides of a comparison', () => {
    expect(sourceQueryTerms('Compare Novo Nordisk vs Eli Lilly market share over 5 years.'))
      .toBe('Compare Novo Nordisk Eli Lilly 5 years');
  });

  it('never returns nothing for a question made only of framing words', () => {
    expect(sourceQueryTerms('What is the market size?')).toBe('What is the market size?');
    expect(sourceQueryTerms('')).toBe('');
    expect(sourceQueryTerms(undefined)).toBe('');
  });

  it('caps the number of terms', () => {
    const many = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda';
    expect(sourceQueryTerms(many).split(' ').length).toBe(8);
  });
});
