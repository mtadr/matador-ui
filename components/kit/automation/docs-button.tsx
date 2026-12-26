import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Opens the Docs page at one of its sections. */
export function DocsButton({ section }: { section: string }) {
  return (
    <Button asChild size="sm" variant="ghost">
      <Link href={`/docs#${section}`}><BookOpen />Docs</Link>
    </Button>
  );
}
