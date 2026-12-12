/**
 * Contract test for the PowerPoint export path.
 * Exercises the pptxgenjs primitives the exporter uses and asserts the output is
 * a real .pptx package, so a dependency bump or downgrade that breaks export
 * fails here rather than in the UI.
 */
import assert from 'node:assert';
const mod = await import('pptxgenjs');
const PptxGenJS = mod.default || mod;
const pptx = new PptxGenJS();
pptx.layout = 'LAYOUT_16x9';
const s = pptx.addSlide();
s.background = { color: '0B0F19' };
s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.25, h: '100%', fill: { color: 'F59E0B' } });
s.addText('CureCoders deck', { x: 1, y: 2, w: 10, h: 1, fontSize: 36, bold: true, color: 'FFFFFF' });
const buf = Buffer.from(await pptx.write({ outputType: 'nodebuffer' }));
assert.ok(buf.length > 5000, `pptx too small: ${buf.length}`);
assert.strictEqual(buf.slice(0, 2).toString('latin1'), 'PK', 'not a zip package');
const t = buf.toString('latin1');
assert.ok(t.includes('ppt/slides/slide1.xml'), 'slide1.xml missing');
assert.ok(t.includes('ppt/presentation.xml'), 'presentation.xml missing');
console.log(`PASS pptx export contract: ${buf.length} bytes`);
