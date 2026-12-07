import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeadWhatsAppMessage,
  buildLeadWhatsAppUrl,
  normalizeWhatsAppPhone,
} from '../src/lib/lead-whatsapp.ts';

test('Normaliza celulares colombianos de 10 dígitos agregando 57 sin duplicarlo', () => {
  assert.equal(normalizeWhatsAppPhone('300 123 4567'), '573001234567');
  assert.equal(normalizeWhatsAppPhone('(312) 238-4172'), '573122384172');
  assert.equal(normalizeWhatsAppPhone('+57 300 123 4567'), '573001234567');
  assert.equal(normalizeWhatsAppPhone('573001234567'), '573001234567');
});

test('Rechaza teléfonos ausentes o inválidos sin generar enlace', () => {
  assert.equal(normalizeWhatsAppPhone(''), null);
  assert.equal(normalizeWhatsAppPhone(null), null);
  assert.equal(normalizeWhatsAppPhone('12345'), null);
  assert.equal(normalizeWhatsAppPhone('0000000000'), null);
  assert.equal(
    buildLeadWhatsAppUrl({ fullName: 'Ana', phone: '123', projectName: 'Corales' }),
    null
  );
});

test('Personaliza el mensaje con proyecto o texto genérico y codifica con encodeURIComponent', () => {
  const withProject = buildLeadWhatsAppMessage('Carlos Pérez', 'Corales del Viento');
  assert.equal(
    withProject,
    'Hola, Carlos Pérez. Te saluda el equipo de Grupo AAA. Recibimos tu solicitud de información sobre Corales del Viento y queremos ayudarte. ¿Qué información te gustaría conocer?'
  );

  const withoutProject = buildLeadWhatsAppMessage('María', null);
  assert.equal(
    withoutProject,
    'Hola, María. Te saluda el equipo de Grupo AAA. Recibimos tu solicitud de información sobre nuestros proyectos inmobiliarios y queremos ayudarte. ¿Qué información te gustaría conocer?'
  );

  const url = buildLeadWhatsAppUrl({
    fullName: 'Carlos Pérez',
    phone: '+57 300-123-4567',
    projectName: 'Corales del Viento',
  });
  assert.equal(
    url,
    `https://wa.me/573001234567?text=${encodeURIComponent(withProject)}`
  );
});
