import type { Metadata } from 'next';
import { BookOpen } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';

export const metadata: Metadata = { title: 'Docs · Trading UI kit' };

/** Section names only. Write your own text for each one. */
const SECTIONS = ['Getting started', 'Dashboard', 'Trade', 'Portfolio', 'Signals', 'Channels', 'Strategies', 'Entry checks', 'Watchdog', 'Accounts', 'Questions and answers'];

const anchor = (title: string) => title.toLowerCase().replaceAll(' ', '-');

export default function DocsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl p-4 md:p-6">
      <h1 className="flex items-center gap-3 text-4xl font-extrabold tracking-[-0.03em] lg:text-5xl">
        <BookOpen className="h-8 w-8 lg:h-10 lg:w-10" /> Docs
      </h1>
      <p className="mt-2 text-muted-foreground">Placeholder page. The sections are here, and the text is yours to write.</p>
      <div className="mt-8 gap-8 md:flex">
        <nav aria-label="Docs sections" className="mb-6 flex shrink-0 flex-wrap gap-1 md:sticky md:top-6 md:mb-0 md:w-48 md:flex-col md:self-start">
          {SECTIONS.map((title) => (
            <a key={title} href={`#${anchor(title)}`} className="rounded-[10px] px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-hover hover:text-foreground">{title}</a>
          ))}
        </nav>
        <div className="min-w-0 flex-1 space-y-4">
          {SECTIONS.map((title) => (
            <Card key={title} id={anchor(title)} className="scroll-mt-6">
              <CardContent className="p-6">
                <h2 className="text-lg font-medium tracking-tight">{title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">Nothing written yet.</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
