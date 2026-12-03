'use client';
import { useState } from 'react';
import { buildWhatsAppUrl } from '@/lib/contact';
import { Search, X, ChevronDown } from 'lucide-react';

export default function FAQSection() {
  const [activeCategory, setActiveCategory] = useState('Todas');
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const [searchTerm, setSearchTerm] = useState('');

  const categories = ['Todas', 'Legal & Títulos', 'Financiero', 'Servicios & Obras', 'Ubicación'];

  const faqs = [
    {
      question: '¿Los lotes cuentan con escritura pública y matrícula independiente?',
      answer: 'Sí, absolutamente. Todos nuestros proyectos se entregan con escritura pública individual, desenglobe y matrícula inmobiliaria independiente libre de todo gravamen. Somos desarrolladores legales directos.',
      category: 'Legal & Títulos'
    },
    {
      question: '¿Cómo se garantiza el suministro de agua y energía eléctrica?',
      answer: 'Las parcelaciones se entregan con redes de energía eléctrica instaladas (acometida a punto cero del lote) y suministro de agua garantizado, ya sea a través de red de acueducto municipal o pozos profundos propios con planta de tratamiento, dependiendo del proyecto.',
      category: 'Servicios & Obras'
    },
    {
      question: '¿Puedo comprar si estoy reportado en centrales de riesgo o resido en el exterior?',
      answer: 'Sí. Ofrecemos financiación directa sin intermediación bancaria, lo que significa que no revisamos centrales de riesgo (Datacrédito) y los colombianos en el exterior o extranjeros pueden invertir fácilmente con mínimos requisitos.',
      category: 'Financiero'
    },
    {
      question: '¿Hay un tiempo límite para construir o un manual arquitectónico?',
      answer: 'No te obligamos a construir en un tiempo determinado; puedes dejar tu lote como inversión a largo plazo. Sin embargo, para proteger la plusvalía y la estética del condominio, existe un reglamento de propiedad horizontal y lineamientos de fachada (Diseño Bioclimático).',
      category: 'Legal & Títulos'
    },
    {
      question: '¿Qué tan accesible es el acceso a la playa desde mi lote?',
      answer: 'Dependiendo del proyecto. En el caso de Corales del Viento, está a tan solo 5 min del mar Caribe con acceso directo por vía conformada.',
      category: 'Ubicación'
    }
  ];

  const filteredFaqs = faqs.filter(faq => {
    const matchesCategory = activeCategory === 'Todas' || faq.category === activeCategory;
    const term = searchTerm.trim().toLowerCase();
    const matchesSearch = !term || 
      faq.question.toLowerCase().includes(term) || 
      faq.answer.toLowerCase().includes(term);
    return matchesCategory && matchesSearch;
  });

  return (
    <section id="faq" className="py-24 px-6 lg:px-8 bg-white border-t border-gray-100">
      <div className="container mx-auto max-w-4xl">
        <div className="text-center mb-12">
          <p className="text-[var(--color-caribbean-blue)] uppercase tracking-widest text-xs font-bold mb-2 bg-blue-50 inline-block px-4 py-1.5 rounded-full">
            CLARIDAD ABSOLUTA
          </p>
          <h2 className="text-4xl font-bold text-[var(--color-caribbean-dark)] mb-4">
            Preguntas Frecuentes
          </h2>
          <p className="text-gray-500 mb-8">
            Respuestas claras y fundamentadas a las dudas más comunes de nuestros compradores.
          </p>
          
          {/* Real-time interactive search */}
          <div className="relative max-w-xl mx-auto mb-10">
            <input 
              type="text" 
              aria-label="Buscar en preguntas frecuentes"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="¿Qué quieres saber? (ej: escrituras, agua, cuotas, playa...)"
              className="w-full pl-12 pr-12 py-3.5 rounded-xl border border-gray-200 focus:outline-none focus:border-[var(--color-caribbean-blue)] focus:ring-2 focus:ring-[var(--color-caribbean-blue)]/20 text-base sm:text-sm shadow-sm transition-all"
            />
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-black" />
            {searchTerm && (
              <button 
                onClick={() => setSearchTerm('')} 
                className="absolute right-2 top-1/2 transform -translate-y-1/2 text-xs text-black hover:text-gray-700 bg-gray-100 rounded-full w-8 h-8 flex items-center justify-center cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X className="w-3.5 h-3.5 text-black" />
              </button>
            )}
          </div>

          {/* Categories */}
          <div className="flex flex-wrap justify-center gap-2 mb-10">
            {categories.map(cat => (
              <button 
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-5 py-2.5 min-h-[44px] rounded-full text-xs font-bold transition-all flex items-center justify-center cursor-pointer ${activeCategory === cat ? 'bg-[var(--color-caribbean-dark)] text-white shadow-md' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'}`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Accordion */}
        <div className="space-y-4">
          {filteredFaqs.map((faq, idx) => {
            const isOpen = openIndex === idx;
            const buttonId = `faq-button-${idx}`;
            const panelId = `faq-panel-${idx}`;
            return (
              <div key={idx} className={`border ${isOpen ? 'border-[var(--color-caribbean-blue)] shadow-md' : 'border-gray-200'} rounded-2xl overflow-hidden transition-all duration-300`}>
                <button
                  id={buttonId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full px-6 py-5 flex items-center justify-between text-left bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-caribbean-blue)]"
                >
                  <div className="flex items-center gap-4">
                    <span className={`text-sm font-bold ${isOpen ? 'text-[var(--color-caribbean-blue)]' : 'text-gray-400'}`}>
                      0{idx + 1}
                    </span>
                    <span className={`text-sm md:text-base font-bold ${isOpen ? 'text-[var(--color-caribbean-dark)]' : 'text-gray-700'}`}>
                      {faq.question}
                    </span>
                  </div>
                  <ChevronDown className={`w-5 h-5 transform transition-transform duration-300 text-black ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className={`px-6 md:px-14 pb-5 text-gray-500 text-sm leading-relaxed transition-all duration-300 ${isOpen ? 'block' : 'hidden'}`}
                >
                  {faq.answer}
                </div>
              </div>
            );
          })}
        </div>
        
        <div className="text-center mt-12">
          <p className="text-sm text-gray-500 mb-4">¿Tienes una duda particular que no está listada?</p>
          <a href={buildWhatsAppUrl('Hola! Tengo una consulta sobre los proyectos de Grupo AAA para el área de asesoría jurídica.')} target="_blank" rel="noopener noreferrer" className="text-[var(--color-caribbean-blue)] font-bold hover:underline">
            Hablar con un Asesor Jurídico &rarr;
          </a>
        </div>
      </div>
    </section>
  );
}
