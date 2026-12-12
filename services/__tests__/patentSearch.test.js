import { describe, it, expect, afterEach, vi } from 'vitest';
import { fetchPatents } from '../patentSearch.js';

// The bug: a refused source and an empty result both came back as [], so the
// panel read "no patents" when the truth was "we never got an answer".
const jsonOk = { results: { cluster: [{ result: [
  { patent: { title: 'Stable <b>semaglutide</b> composition', publication_number: 'US1234567B2', assignee: 'Novo Nordisk A/S' } },
] }] } };

afterEach(() => { vi.unstubAllGlobals(); });

describe('fetchPatents', () => {
  it('returns the patents and says the source answered', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(jsonOk), { status: 200 })));
    const result = await fetchPatents('semaglutide');
    expect(result.ok).toBe(true);
    expect(result.reason).toBeNull();
    expect(result.patents).toHaveLength(1);
    expect(result.patents[0].title).toBe('Stable semaglutide composition');
    expect(result.patents[0].url).toContain('US1234567B2');
  });

  it('says the source answered and found nothing, when the list is empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results: { cluster: [] } }), { status: 200 })));
    const result = await fetchPatents('nothing-here');
    expect(result.ok).toBe(true);
    expect(result.patents).toEqual([]);
  });

  it('reports a refusal with its status instead of pretending it was empty', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Forbidden', { status: 403 })));
    const result = await fetchPatents('semaglutide');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('http 403');
    expect(result.patents).toEqual([]);
  });

  it('tells a consent page apart from a result list', async () => {
    const html = '<!doctype html><html><body>Before you continue to Google</body></html>';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(html, { status: 200 })));
    const result = await fetchPatents('semaglutide');
    expect(result.ok).toBe(false);
    expect(result.reason.startsWith('not json:')).toBe(true);
    expect(result.reason).toContain('Before you continue');
  });

  it('reports a network failure rather than an empty list', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('connect ECONNREFUSED'); }));
    const result = await fetchPatents('semaglutide');
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('request failed');
    expect(result.reason).toContain('ECONNREFUSED');
  });

  it('does not call the source for an empty query', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    const result = await fetchPatents('   ');
    expect(spy).not.toHaveBeenCalled();
    expect(result).toEqual({ patents: [], ok: true, reason: null });
  });
});
