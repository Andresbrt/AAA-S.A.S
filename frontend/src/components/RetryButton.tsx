'use client';

import { useRouter } from 'next/navigation';
import { RotateCw } from 'lucide-react';

export default function RetryButton({
  label = 'Reintentar',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => router.refresh()}
      className={
        className ||
        'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[var(--color-caribbean-dark)] text-white font-semibold text-sm hover:bg-[#2b596d] transition-colors cursor-pointer'
      }
    >
      <RotateCw className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );
}
