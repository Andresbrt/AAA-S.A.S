"use client";
import { useState, useEffect } from 'react';
import Image from '@/components/ResilientImage';
import { motion, AnimatePresence } from 'framer-motion';
import { PiCaretLeftLight, PiCaretRightLight } from 'react-icons/pi';

export default function ProjectGallery({
  images,
  projectName,
}: {
  images?: string[];
  projectName?: string;
}) {
  const defaultImages = [
    'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?q=80&w=2075&auto=format&fit=crop', // Luxury pool/house
    'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?q=80&w=2070&auto=format&fit=crop', // Modern architecture
    'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?q=80&w=2053&auto=format&fit=crop', // Interior
    'https://images.unsplash.com/photo-1499793983690-e29da59ef1c2?q=80&w=2070&auto=format&fit=crop', // Coastal/Nature
  ];

  const displayImages = images && images.length > 0 ? images : defaultImages;
  const [selectedIndex, setCurrentIndex] = useState(0);
  const currentIndex = selectedIndex % displayImages.length;
  const [paused, setPaused] = useState(false);

  const next = () => setCurrentIndex((prev) => (prev + 1) % displayImages.length);
  const prev = () => setCurrentIndex((prev) => (prev - 1 + displayImages.length) % displayImages.length);

  // Auto-play
  useEffect(() => {
    if (paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setCurrentIndex(index => (index + 1) % displayImages.length), 5000);
    return () => clearInterval(timer);
  }, [paused, displayImages.length]);

  return (
    <div className="relative w-full h-[400px] md:h-[500px] rounded-3xl overflow-hidden group shadow-sm border border-gray-100" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocusCapture={() => setPaused(true)}>
      <AnimatePresence mode="wait">
        <motion.div
          key={currentIndex}
          initial={{ opacity: 0, scale: 1.05 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: "easeInOut" }}
          className="absolute inset-0"
        >
          <div className="absolute inset-0 overflow-hidden bg-slate-900/5">
            {/* Fondo ambiental difuminado para llenar el contenedor armónicamente */}
            <Image 
              src={displayImages[currentIndex]} 
              alt=""
              fill
              aria-hidden="true"
              className="object-cover blur-2xl opacity-35 scale-110"
            />
            {/* Imagen principal en alta definición */}
            <Image 
              src={displayImages[currentIndex]} 
              alt={`Fotografía de ${projectName || 'el proyecto'} ${currentIndex + 1}`}
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 100vw, 100vw"
              className="object-cover relative z-10 transition-transform duration-700 group-hover:scale-105"
              priority={currentIndex === 0}
            />
          </div>
        </motion.div>
      </AnimatePresence>

      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none z-20"></div>

      {/* Navigation Controls */}
      <div className="absolute inset-0 flex items-center justify-between p-4 md:p-6 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-300 z-30">
        <button type="button" aria-label="Foto anterior" onClick={prev} className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-white hover:text-[var(--color-caribbean-dark)] transition-all shadow-lg">
          <PiCaretLeftLight size={24} />
        </button>
        <button type="button" aria-label="Siguiente foto" onClick={next} className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-white hover:text-[var(--color-caribbean-dark)] transition-all shadow-lg">
          <PiCaretRightLight size={24} />
        </button>
      </div>

      <button type="button" onClick={() => setPaused(value => !value)}
        className="absolute top-4 right-4 z-30 rounded bg-black/60 px-3 py-2 text-sm text-white"
        aria-label={paused ? 'Reanudar presentación' : 'Pausar presentación'}>
        {paused ? 'Reanudar' : 'Pausar'}
      </button>
      {/* Dots */}
      <div className="absolute bottom-6 left-0 right-0 z-30 flex justify-center gap-3">
        {displayImages.map((_, i) => (
          <button 
            key={i}
            type="button"
            aria-label={`Ver foto ${i + 1}`}
            aria-current={i === currentIndex ? 'true' : undefined}
            onClick={() => setCurrentIndex(i)}
            className={`h-1.5 rounded-full transition-all duration-500 ${i === currentIndex ? 'bg-white w-8 shadow-[0_0_10px_rgba(255,255,255,0.8)]' : 'bg-white/40 hover:bg-white/80 w-2'}`}
          />
        ))}
      </div>
    </div>
  );
}
