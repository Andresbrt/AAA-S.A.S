import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = ts.transpileModule(
  fs.readFileSync('src/lib/project-presentation.ts', 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }
).outputText;

const mod = {};
new Function('exports', source)(mod);

test('proyecto nuevo sin campos no hereda precios, mar ni FAQs de Corales', () => {
  const project = {
    id: 'p-new',
    name: 'Parcelación Bosque Alto',
    slug: 'parcelacion-bosque-alto',
  };
  assert.equal(mod.formatProjectPrice(project.minPrice, project.priceUnit), null);
  assert.equal(mod.getProjectSeaDistance(project), null);
  assert.equal(mod.isProjectBeachfront(project), false);
  assert.deepEqual(mod.getProjectFaqs(project, '+57 312 238 4172'), []);

  const room = mod.getVirtualRoomConfig(project, false);
  assert.equal(room.title, 'SALA DE VENTAS VIRTUAL');
  assert.equal(room.banner, null);
  assert.equal(room.showBeachfrontFilter, false);
  assert.ok(!room.subtitle.includes('260.000'));
  assert.ok(!room.subtitle.toLowerCase().includes('corales'));
});

test('proyecto con datos propios usa su unidad, distancia, sala virtual y FAQs', () => {
  const project = {
    id: 'p-custom',
    name: 'Hacienda San Rafael',
    slug: 'hacienda-san-rafael',
    minPrice: 180000,
    priceUnit: 'm²',
    seaDistanceLabel: 'A 20 min de Montería',
    beachfront: false,
    virtualRoomTitle: 'Mapa de Lotes Hacienda San Rafael',
    virtualRoomSubtitle: 'Explora los lotes campestres disponibles.',
    virtualRoomBanner: 'ZONA CAMPESTRE · BOSQUE NATIVO',
    faqs: [{ question: '¿Tiene agua potable?', answer: 'Sí, acueducto veredal.' }],
  };

  assert.equal(mod.formatProjectPrice(project.minPrice, project.priceUnit).full, '$180.000 / m²');
  assert.equal(mod.getProjectSeaDistance(project), 'A 20 min de Montería');
  assert.equal(mod.isProjectBeachfront(project), false);

  const faqs = mod.getProjectFaqs(project, '+57 312 238 4172');
  assert.equal(faqs.length, 1);
  assert.equal(faqs[0].question, '¿Tiene agua potable?');

  const room = mod.getVirtualRoomConfig(project, false);
  assert.equal(room.title, 'Mapa de Lotes Hacienda San Rafael');
  assert.equal(room.banner, 'ZONA CAMPESTRE · BOSQUE NATIVO');
  assert.equal(room.showBeachfrontFilter, false);
});

test('Corales del Viento conserva sus FAQs verificadas si aún no tiene FAQs personalizadas', () => {
  const corales = {
    id: 'p-corales',
    name: 'Condominio Campestre Corales del Viento',
    slug: 'condominio-campestre-corales-del-viento',
    cityName: 'San Bernardo del Viento',
    minPrice: 260000,
    priceUnit: 'm²',
    beachfront: true,
    hasFinancingCalculator: true,
  };
  const faqs = mod.getProjectFaqs(corales, '+57 312 238 4172');
  assert.equal(faqs.length, 5);
  assert.ok(faqs[0].question.includes('Corales del Viento'));
});
