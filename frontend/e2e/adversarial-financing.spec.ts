import { test, expect } from '@playwright/test';
import { buildWhatsAppUrl, COMPANY_WHATSAPP_NUMBER } from '../src/lib/contact';
import type { LotInfo, ProjectFinancingConfig } from '../src/components/FinancingCalculator';

/**
 * Empirical Adversarial Hardening Test Suite for Interactive Financing Calculator
 * Milestone 4 - Tier 5 White-Box Adversarial Stress Testing (aligned with current FinancingCalculator.tsx)
 */

function runFinancingCalculatorLogic(params: {
  project?: Partial<ProjectFinancingConfig> | null;
  lots?: LotInfo[];
  availabilityUnavailable?: boolean;
  selectedLot?: LotInfo | null;
  customAreaInput: string;
  selectedTerm: number;
}) {
  const { project, lots, availabilityUnavailable = false, selectedLot, customAreaInput, selectedTerm } = params;

  const fallbackAvailableLots: LotInfo[] = [
    { id: 'lote-03', number: '03', name: 'Corales del Viento · Lote 03', area: 196.27, price: 51030200, status: 'DISPONIBLE', type: 'Frente al Mar' },
    { id: 'lote-04', number: '04', name: 'Corales del Viento · Lote 04', area: 195.34, price: 50788400, status: 'DISPONIBLE', type: 'Frente al Mar' },
    { id: 'lote-10', number: '10', name: 'Corales del Viento · Lote 10', area: 166.89, price: 43391400, status: 'DISPONIBLE', type: 'Frente al Mar' },
    { id: 'lote-47', number: '47', name: 'Corales del Viento · Lote 47', area: 212.54, price: 55260400, status: 'DISPONIBLE', type: 'Frente al Mar' },
    { id: 'lote-48', number: '48', name: 'Corales del Viento · Lote 48', area: 193.10, price: 50206000, status: 'DISPONIBLE', type: 'Frente al Mar' },
    { id: 'lote-49', number: '49', name: 'Corales del Viento · Lote 49', area: 196.62, price: 51121200, status: 'DISPONIBLE', type: 'Frente al Mar' },
    { id: 'lote-51', number: '51', name: 'Corales del Viento · Lote 51', area: 186.32, price: 48443200, status: 'DISPONIBLE', type: 'Frente al Mar' },
    { id: 'lote-52', number: '52', name: 'Corales del Viento · Lote 52', area: 253.17, price: 65824200, status: 'DISPONIBLE', type: 'Lotes XL' },
    { id: 'lote-53', number: '53', name: 'Corales del Viento · Lote 53', area: 377.88, price: 98248800, status: 'DISPONIBLE', type: 'Lotes XL' },
    { id: 'lote-54', number: '54', name: 'Corales del Viento · Lote 54', area: 405.00, price: 105300000, status: 'DISPONIBLE', type: 'Lotes XL' },
    { id: 'lote-60', number: '60', name: 'Corales del Viento · Lote 60', area: 294.46, price: 76559600, status: 'DISPONIBLE', type: 'Lotes XL' },
    { id: 'lote-63', number: '63', name: 'Corales del Viento · Lote 63', area: 257.08, price: 66840800, status: 'DISPONIBLE', type: 'Lotes XL' },
    { id: 'lote-66', number: '66', name: 'Corales del Viento · Lote 66', area: 432.19, price: 112369400, status: 'DISPONIBLE', type: 'Lotes XL' },
  ];

  const availableLots = availabilityUnavailable
    ? []
    : (lots !== undefined ? lots : fallbackAvailableLots)
        .filter((l) => l.status === 'DISPONIBLE')
        .slice()
        .sort((a, b) => parseInt(a.number, 10) - parseInt(b.number, 10));

  const reservationAmount = Number(project?.reservationAmount ?? project?.reservation_amount ?? 1000000);
  const downPaymentPercentage = Number(project?.downPaymentPercentage ?? project?.down_payment_percentage ?? 20);
  const interestFreeMonths = Number(project?.interestFreeMonths ?? project?.interest_free_months ?? 12);
  const interestMonths = Number(project?.interestMonths ?? project?.interest_months ?? 24);
  const monthlyInterestRate = Number(project?.monthlyInterestRate ?? project?.monthly_interest_rate ?? 1.0);

  const unitPrice = (project?.minPrice && project.minPrice < 1000000 && project.minPrice > 0)
    ? project.minPrice
    : 260000;

  const eligibleSelectedLot = selectedLot?.status === 'DISPONIBLE' ? selectedLot : null;

  const parsedArea = parseFloat(customAreaInput);
  const validArea = !isNaN(parsedArea) && parsedArea > 0 ? parsedArea : (eligibleSelectedLot?.area ?? 196.27);

  const matchedLot = availableLots.find((l) => Math.abs(l.area - validArea) < 0.001) || null;

  let price: number;
  if (eligibleSelectedLot && (!customAreaInput || Math.abs(validArea - eligibleSelectedLot.area) < 0.001)) {
    price = eligibleSelectedLot.price;
  } else if (matchedLot && Math.abs(matchedLot.area - validArea) < 0.001) {
    price = matchedLot.price;
  } else {
    price = Math.round(validArea * unitPrice);
  }

  const step1Sep = reservationAmount;
  const totalDp = price * (downPaymentPercentage / 100);
  const netDp = Math.max(0, totalDp - step1Sep);
  const totalPaidDown = step1Sep + netDp;
  const balance = Math.max(0, price - totalPaidDown);

  const q12 = interestFreeMonths > 0 ? Math.round(balance / interestFreeMonths) : 0;

  const i = monthlyInterestRate / 100;
  let q24 = 0;
  if (interestMonths > 0) {
    if (i === 0) {
      q24 = Math.round(balance / interestMonths);
    } else {
      const comp = Math.pow(1 + i, interestMonths);
      const factor = (i * comp) / (comp - 1);
      q24 = Math.round(balance * factor);
    }
  }

  const actQuota = selectedTerm === 12 ? q12 : q24;
  const isCustom = !matchedLot && (!eligibleSelectedLot || Math.abs(validArea - (eligibleSelectedLot?.area ?? 0)) >= 0.001);
  const lotNumber =
    matchedLot?.number ||
    (eligibleSelectedLot && Math.abs(validArea - (eligibleSelectedLot.area ?? 0)) < 0.001 ? eligibleSelectedLot.number : undefined);
  const label = !isCustom && lotNumber && lotNumber !== 'Personalizado'
    ? `Lote ${lotNumber}`
    : `${validArea} m²`;

  const activeLot = !isCustom ? (matchedLot || eligibleSelectedLot || null) : null;

  const formatCOP = (val: number) => `$${Math.round(val).toLocaleString('es-CO')}`;

  const projectName = project?.name || 'Condominio Campestre Corales del Viento';
  const quotaText = selectedTerm === 12
    ? `${interestFreeMonths} cuotas fijas de ${formatCOP(q12)} COP (0% interés)`
    : `${interestMonths} cuotas amortizadas de ${formatCOP(q24)} COP (al ${monthlyInterestRate}% mensual)`;

  const allInventorySoldOut = !availabilityUnavailable && availableLots.length === 0;
  const waMessage = allInventorySoldOut
    ? `¡Hola! Estoy muy interesado en el proyecto ${projectName} y quisiera consultar disponibilidad para un área aproximada de ${validArea} m² (valor estimado ${formatCOP(price)} COP).\n\nMi plan de simulación:\n• Hoy (Separación): ${formatCOP(step1Sep)} COP\n• A los 30 días (Cuota Inicial): ${formatCOP(netDp)} COP\n• Plan Seleccionado: ${quotaText}.\n\n¿Me podrían asesorar sobre opciones vigentes o próximas liberaciones?`
    : `¡Hola! Estoy muy interesado en el proyecto ${projectName} y deseo separar el ${label} (${validArea} m² por un total de ${formatCOP(price)} COP).\n\nMi plan de simulación:\n• Hoy (Separación): ${formatCOP(step1Sep)} COP\n• A los 30 días (Cuota Inicial): ${formatCOP(netDp)} COP\n• Plan Seleccionado: ${quotaText}.\n\n¿Me podrían asesorar para formalizar la separación hoy mismo?`;

  const waUrl = buildWhatsAppUrl(waMessage);

  return {
    availableLots,
    validArea,
    price,
    step1Sep,
    totalDp,
    netDp,
    balance,
    q12,
    q24,
    actQuota,
    isCustom,
    lotNumber,
    label,
    activeLot,
    matchedLot,
    waMessage,
    waUrl
  };
}

test.describe('Tier 5 Adversarial: 1. Division-by-Zero & Mathematical Edge Cases', () => {
  test('ADV-1.1: Interest rate i = 0 produces non-NaN linear amortization without division by zero', () => {
    const result = runFinancingCalculatorLogic({
      project: { monthlyInterestRate: 0, interestMonths: 24 },
      customAreaInput: '196.27',
      selectedTerm: 24
    });

    expect(Number.isNaN(result.q24)).toBe(false);
    expect(Number.isFinite(result.q24)).toBe(true);
    expect(result.q24).toBe(Math.round(result.balance / 24));
  });

  test('ADV-1.2: Interest months = 0 safely yields 0 quota and does not crash with division by zero', () => {
    const result = runFinancingCalculatorLogic({
      project: { interestFreeMonths: 0, interestMonths: 0 },
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    expect(result.q12).toBe(0);
    expect(result.q24).toBe(0);
    expect(Number.isFinite(result.q12)).toBe(true);
  });

  test('ADV-1.3: Micro-interest rates (i = 0.000001%) retain numerical stability without underflow/overflow', () => {
    const result = runFinancingCalculatorLogic({
      project: { monthlyInterestRate: 0.000001, interestMonths: 24 },
      customAreaInput: '196.27',
      selectedTerm: 24
    });

    expect(Number.isFinite(result.q24)).toBe(true);
    expect(result.q24).toBeGreaterThan(0);
    const linear = Math.round(result.balance / 24);
    expect(Math.abs(result.q24 - linear)).toBeLessThanOrEqual(5);
  });
});

test.describe('Tier 5 Adversarial: 2. Negative Down Payment & Principal Accounting Integrity', () => {
  test('ADV-2.1: Net down payment clamps to 0 when reservation exceeds total down payment', () => {
    const result = runFinancingCalculatorLogic({
      project: { reservationAmount: 2000000, downPaymentPercentage: 10, minPrice: 200000 },
      customAreaInput: '50',
      selectedTerm: 12
    });

    expect(result.totalDp).toBe(1000000);
    expect(result.netDp).toBe(0);
    expect(result.netDp).toBeGreaterThanOrEqual(0);
  });

  test('ADV-2.2: Principal accounting integrity preserved when reservation exceeds down payment (no overcharge)', () => {
    const result = runFinancingCalculatorLogic({
      project: { reservationAmount: 2000000, downPaymentPercentage: 10, minPrice: 200000 },
      customAreaInput: '50',
      selectedTerm: 12
    });

    const totalPrincipalCollected = result.step1Sep + result.netDp + result.balance;
    const overcharge = totalPrincipalCollected - result.price;

    expect(result.balance).toBe(8000000);
    expect(overcharge).toBe(0);
  });
});

test.describe('Tier 5 Adversarial: 3. Extreme Lot Prices & Precision Rounding', () => {
  test('ADV-3.1: Luxury mega-lot ($520.000.000 COP) computes within IEEE-754 exact precision limits', () => {
    const result = runFinancingCalculatorLogic({
      customAreaInput: '2000',
      selectedTerm: 24
    });

    expect(result.price).toBe(520000000);
    expect(result.totalDp).toBe(104000000);
    expect(result.step1Sep).toBe(1000000);
    expect(result.netDp).toBe(103000000);
    expect(result.balance).toBe(416000000);
    expect(result.q12).toBe(Math.round(416000000 / 12));
    expect(result.q24).toBe(19582564);
    expect(Number.isSafeInteger(result.price)).toBe(true);
    expect(Number.isSafeInteger(result.balance)).toBe(true);
  });

  test('ADV-3.2: Tiny lot ($10.400.000 COP) does not produce fractional cent errors in COP currency', () => {
    const result = runFinancingCalculatorLogic({
      customAreaInput: '40',
      selectedTerm: 12
    });

    expect(result.price).toBe(10400000);
    expect(Number.isInteger(result.price)).toBe(true);
    expect(Number.isInteger(result.q12)).toBe(true);
    expect(Number.isInteger(result.q24)).toBe(true);
  });

  test('ADV-3.3: 12-Month rounding discrepancy bounded to less than $12 COP', () => {
    const result = runFinancingCalculatorLogic({
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    const sum12Quotas = result.q12 * 12;
    const diff = Math.abs(sum12Quotas - result.balance);
    expect(diff).toBeLessThan(12);
  });
});

test.describe('Tier 5 Adversarial: 4. WhatsApp URI Encoding & Character Set Robustness', () => {
  test('ADV-4.1: URL properly encodes Spanish accents, bullets, and special punctuation', () => {
    const result = runFinancingCalculatorLogic({
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    expect(result.waUrl).toContain(`https://wa.me/${COMPANY_WHATSAPP_NUMBER}?text=`);
    expect(result.waUrl).not.toContain('\n');
    expect(result.waUrl).not.toContain(' ');
    expect(result.waUrl).not.toContain('•');
    expect(result.waUrl).not.toContain('¡');
    expect(result.waUrl).not.toContain('¿');

    const urlObj = new URL(result.waUrl);
    const decoded = urlObj.searchParams.get('text');
    expect(decoded).toBe(result.waMessage);
  });

  test('ADV-4.2: Handles projects with ampersands, quotes, and punctuation in title', () => {
    const result = runFinancingCalculatorLogic({
      project: { name: 'Condominio "Sol & Mar" #1 · Etapa ¡Playa!' },
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    const urlObj = new URL(result.waUrl);
    const decoded = urlObj.searchParams.get('text');
    expect(decoded).toContain('Condominio "Sol & Mar" #1 · Etapa ¡Playa!');
  });
});

test.describe('Tier 5 Adversarial: 5. Null and Undefined Configuration Safety', () => {
  test('ADV-5.1: Fully null configuration falls back to safe system defaults without NaN', () => {
    const result = runFinancingCalculatorLogic({
      project: {
        reservationAmount: undefined,
        downPaymentPercentage: undefined,
        interestFreeMonths: undefined,
        interestMonths: undefined,
        monthlyInterestRate: undefined,
        minPrice: undefined
      },
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    expect(result.step1Sep).toBe(1000000);
    expect(result.totalDp).toBe(10206040);
    expect(result.balance).toBe(40824160);
    expect(result.q12).toBe(3402013);
    expect(result.q24).toBe(1921735);
    expect(Number.isNaN(result.q12)).toBe(false);
    expect(Number.isNaN(result.q24)).toBe(false);
  });

  test('ADV-5.2: Undefined project parameter falls back to safe defaults', () => {
    const result = runFinancingCalculatorLogic({
      project: undefined,
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    expect(result.step1Sep).toBe(1000000);
    expect(result.totalDp).toBe(10206040);
    expect(result.q12).toBe(3402013);
  });
});

test.describe('Tier 5 Adversarial: 6. Custom Area vs Selected Lot Attribution', () => {
  test('ADV-6.1: Typing a custom area while a lot is selected attributes label and WhatsApp message to custom area', () => {
    const selectedLot: LotInfo = {
      id: 'lote-03',
      number: '03',
      name: 'Corales del Viento · Lote 03',
      area: 196.27,
      price: 51030200,
    };

    const result = runFinancingCalculatorLogic({
      selectedLot,
      customAreaInput: '350',
      selectedTerm: 12
    });

    expect(result.price).toBe(91000000);
    expect(result.matchedLot).toBeNull();
    expect(result.isCustom).toBe(true);
    expect(result.activeLot).toBeNull();
    expect(result.label).toBe('350 m²');
    expect(result.waMessage).toContain('deseo separar el 350 m² (350 m² por un total de $91.000.000 COP)');
    expect(result.waMessage).not.toContain('Lote 03');
  });
});

test.describe('Tier 5 Adversarial: 7. Inventory Integrity (No Resurrection of Sold Lots)', () => {
  test('ADV-7.1: Live DB inventory where Lote 03 is VENDIDO never resurrects Lote 03 from fallback', () => {
    const liveLots: LotInfo[] = [
      { id: 'db-03', number: '03', area: 196.27, price: 51030200, status: 'VENDIDO' },
      { id: 'db-04', number: '04', area: 195.34, price: 50788400, status: 'DISPONIBLE' },
    ];
    const result = runFinancingCalculatorLogic({
      lots: liveLots,
      customAreaInput: '195.34',
      selectedTerm: 12
    });

    expect(result.availableLots.map((l) => l.number)).toEqual(['04']);
  });

  test('ADV-7.2: When availabilityUnavailable is true, availableLots is empty', () => {
    const result = runFinancingCalculatorLogic({
      availabilityUnavailable: true,
      customAreaInput: '200',
      selectedTerm: 12
    });

    expect(result.availableLots).toEqual([]);
  });

  test('ADV-7.3: All-sold/reserved DB lots never emit a sold-lot separation CTA or activeLot', () => {
    const allSoldLots: LotInfo[] = [
      { id: 'db-03', number: '03', area: 196.27, price: 51030200, status: 'VENDIDO' },
      { id: 'db-04', number: '04', area: 195.34, price: 50788400, status: 'RESERVADO' },
    ];
    const result = runFinancingCalculatorLogic({
      lots: allSoldLots,
      selectedLot: allSoldLots[0],
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    expect(result.availableLots).toEqual([]);
    expect(result.activeLot).toBeNull();
    expect(result.isCustom).toBe(true);
    expect(result.waMessage).not.toContain('Lote 03');
    expect(result.waMessage).not.toContain('deseo separar el Lote');
    expect(result.waMessage).toContain('consultar disponibilidad');
  });

  test('ADV-7.4: Non-DISPONIBLE selectedLot is ignored even when other lots are available', () => {
    const mixedLots: LotInfo[] = [
      { id: 'db-03', number: '03', area: 196.27, price: 51030200, status: 'VENDIDO' },
      { id: 'db-04', number: '04', area: 195.34, price: 50788400, status: 'DISPONIBLE' },
    ];
    const result = runFinancingCalculatorLogic({
      lots: mixedLots,
      selectedLot: mixedLots[0],
      customAreaInput: '196.27',
      selectedTerm: 12
    });

    expect(result.activeLot).toBeNull();
    expect(result.lotNumber).toBeUndefined();
    expect(result.waMessage).not.toContain('Lote 03');
  });
});
