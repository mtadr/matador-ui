'use client';

import { Actions, Choices, Inputs } from '@/components/kit/gallery/controls';
import { Charts, Rows, States } from '@/components/kit/gallery/data';
import { Chat } from '@/components/kit/gallery/chat';
import { Colors, Labels, Type } from '@/components/kit/gallery/foundations';
import { Overlays } from '@/components/kit/gallery/overlays';
import { Replay } from '@/components/kit/gallery/replay';

const SECTIONS = [
  { id: 'colors', title: 'Colors', body: Colors },
  { id: 'type', title: 'Text', body: Type },
  { id: 'buttons', title: 'Buttons', body: Actions },
  { id: 'labels', title: 'Badges and chips', body: Labels },
  { id: 'inputs', title: 'Inputs', body: Inputs },
  { id: 'choices', title: 'Switches and tabs', body: Choices },
  { id: 'overlays', title: 'Menus and dialogs', body: Overlays },
  { id: 'rows', title: 'Cards and tables', body: Rows },
  { id: 'states', title: 'Empty, loading and error', body: States },
  { id: 'charts', title: 'Charts', body: Charts },
  { id: 'replay', title: 'Trade replay', body: Replay },
  { id: 'chat', title: 'AI chat', body: Chat },
];

/** Every building block on one page. Each box names the file its part lives in. */
export default function ComponentsPage() {
  return (
    <div className="w-full space-y-8 p-4 pb-20 md:pb-6">
      <div className="space-y-2">
        <h1 className="text-4xl font-extrabold tracking-[-0.03em] text-foreground lg:text-5xl">Components</h1>
        <p className="text-sm text-muted-foreground">The parts the screens are made of. Each box names its file.</p>
      </div>
      <nav aria-label="Components on this page" className="flex flex-wrap gap-1.5">
        {SECTIONS.map(({ id, title }) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-9 items-center rounded-[10px] bg-panel px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-hover hover:text-foreground">{title}</a>
        ))}
      </nav>
      {SECTIONS.map(({ id, title, body: Body }) => (
        <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-3">
          <h2 id={`${id}-title`} className="text-xl font-bold tracking-tight text-foreground">{title}</h2>
          <div className="grid items-start gap-3 lg:grid-cols-2"><Body /></div>
        </section>
      ))}
    </div>
  );
}
