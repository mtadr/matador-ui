import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One box on the Components page: the part, its name and its file. */
export function Specimen({ name, file, wide, children, className }: { name: string; file: string; wide?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 space-y-4 rounded-[18px] bg-panel p-4', wide && 'lg:col-span-2')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-[13px] font-semibold text-foreground">{name}</h3>
        <code className="break-all font-mono text-micro text-card-sub">{file}</code>
      </div>
      <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>
    </div>
  );
}
