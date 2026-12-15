import type { ProjectDetail, ProjectFaqItem, ProjectSummary } from './api';

const CORALES_SLUG = 'condominio-campestre-corales-del-viento';

export function formatProjectPrice(
  minPrice?: number | null,
  priceUnit?: string | null
): { amount: string; unit: string | null; full: string } | null {
  if (typeof minPrice !== 'number' || !Number.isFinite(minPrice) || minPrice <= 0) {
    return null;
  }
  const amount = `$${minPrice.toLocaleString('es-CO')}`;
  const cleanUnit = priceUnit?.trim() || null;
  return {
    amount,
    unit: cleanUnit,
    full: cleanUnit ? `${amount} / ${cleanUnit}` : `${amount} COP`,
  };
}

export function getProjectSeaDistance(
  project?: Pick<ProjectSummary, 'seaDistanceLabel'> | null
): string | null {
  const val = project?.seaDistanceLabel?.trim();
  return val ? val : null;
}

export function isProjectBeachfront(
  project?: Pick<ProjectSummary, 'beachfront'> | null
): boolean {
  return Boolean(project?.beachfront);
}

export function getProjectFaqs(
  project: ProjectDetail,
  contactPhone: string
): ProjectFaqItem[] {
  const customFaqs = (project.faqs || [])
    .map((f) => ({
      question: (f?.question || '').trim(),
      answer: (f?.answer || '').trim(),
    }))
    .filter((f) => f.question.length > 0 && f.answer.length > 0);

  if (customFaqs.length > 0) {
    return customFaqs;
  }

  // Preserve verified FAQs exclusively for Corales del Viento when custom FAQs have not been edited yet.
  if (project.slug === CORALES_SLUG) {
    const cityLabel = project.cityName || 'San Bernardo del Viento';
    const priceInfo = formatProjectPrice(project.minPrice, project.priceUnit || 'm²');
    const totalFinancingMonths =
      (project.interestFreeMonths || 0) + (project.interestMonths || 0);
    const financingAnswer = project.hasFinancingCalculator
      ? `Sí. ${project.name} cuenta con opciones de financiación directa con Grupo AAA S.A.S${
          totalFinancingMonths > 0 ? ` hasta en ${totalFinancingMonths} cuotas mensuales` : ''
        }${
          project.downPaymentPercentage
            ? ` y cuota inicial desde el ${project.downPaymentPercentage}%`
            : ''
        }. Puedes simular tu plan de pagos según el área del lote directamente en la calculadora de esta página.`
      : `Puedes consultar con nuestros asesores las modalidades de pago y planes vigentes para ${project.name} a través de WhatsApp o el formulario de contacto.`;

    return [
      {
        question: `¿Dónde está ubicado ${project.name} y qué tan cerca queda del mar?`,
        answer: `${project.name} está ubicado en ${cityLabel}, Córdoba, en el Caribe colombiano, a pocos minutos del mar Caribe por vía de acceso conformada. Puedes explorar el entorno y las vías de llegada en el mapa interactivo de esta ficha.`,
      },
      {
        question: `¿Cuál es el valor de los lotes campestres en ${cityLabel} y cómo veo la disponibilidad?`,
        answer: `${
          priceInfo
            ? `El valor de referencia en ${project.name} es desde ${priceInfo.full} en terreno 100 % plano.`
            : `Consulta el valor vigente por lote en ${project.name}.`
        } La disponibilidad actualizada de cada lote, su área exacta y su valor total pueden consultarse directamente en el plano interactivo superior.`,
      },
      {
        question: `¿Los lotes en ${cityLabel} cuentan con financiación directa?`,
        answer: financingAnswer,
      },
      {
        question: `¿Cómo es el proceso de compra y la escrituración de los lotes?`,
        answer: `Los lotes de ${project.name} cuentan con escritura individual registrada y el acompañamiento jurídico y comercial de Grupo AAA S.A.S durante todo el proceso de separación y adquisición.`,
      },
      {
        question: `¿Cómo puedo agendar una visita o solicitar el brochure de ${project.name}?`,
        answer: `Puedes descargar o solicitar el brochure oficial desde esta misma página, o escribirnos directamente por WhatsApp al ${contactPhone} para coordinar asesoría personalizada y agendar tu visita al proyecto.`,
      },
    ];
  }

  // New or other projects without custom FAQs do not inherit or invent FAQs.
  return [];
}

export function getVirtualRoomConfig(
  project?: ProjectDetail | null,
  hasCoastalLots = false
) {
  const priceInfo = formatProjectPrice(project?.minPrice, project?.priceUnit);
  const title = project?.virtualRoomTitle?.trim() || 'SALA DE VENTAS VIRTUAL';
  const subtitle =
    project?.virtualRoomSubtitle?.trim() ||
    (priceInfo
      ? `Selecciona el lote de tu interés para conocer sus dimensiones, ubicación dentro del proyecto y valor de referencia desde ${priceInfo.full}.`
      : 'Selecciona la unidad o lote de tu interés para conocer sus dimensiones, disponibilidad vigente y condiciones comerciales.');
  const banner = project?.virtualRoomBanner?.trim() || null;
  const showBeachfrontFilter = isProjectBeachfront(project) || hasCoastalLots;

  return { title, subtitle, banner, showBeachfrontFilter };
}
