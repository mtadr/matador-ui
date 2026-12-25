'use client';

import { toast } from 'sonner';
import { Specimen } from '@/components/kit/gallery/specimen';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const trigger = (label: string) => <Button variant="secondary">{label}</Button>;

export function Overlays() {
  return (
    <>
      <Specimen name="Menu, popover and tooltip" file="components/ui/dropdown-menu.tsx, popover.tsx, tooltip.tsx">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>{trigger('Menu')}</DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Trade</DropdownMenuLabel>
            <DropdownMenuItem>Edit</DropdownMenuItem><DropdownMenuItem>Copy</DropdownMenuItem>
            <DropdownMenuSeparator /><DropdownMenuItem className="text-destructive">Close</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover>
          <PopoverTrigger asChild>{trigger('Popover')}</PopoverTrigger>
          <PopoverContent className="text-sm text-muted-foreground">A small panel for a short form or a note.</PopoverContent>
        </Popover>
        <TooltipProvider>
          <Tooltip><TooltipTrigger asChild>{trigger('Tooltip')}</TooltipTrigger><TooltipContent>One short hint</TooltipContent></Tooltip>
        </TooltipProvider>
      </Specimen>
      <Specimen name="Dialog, side sheet and message" file="components/ui/dialog.tsx, sheet.tsx, sonner.tsx">
        <Dialog>
          <DialogTrigger asChild>{trigger('Dialog')}</DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Close this trade?</DialogTitle><DialogDescription>This is only an example. Nothing will close.</DialogDescription></DialogHeader>
            <DialogFooter><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><DialogClose asChild><Button>Close trade</Button></DialogClose></DialogFooter>
          </DialogContent>
        </Dialog>
        <Sheet>
          <SheetTrigger asChild>{trigger('Side sheet')}</SheetTrigger>
          <SheetContent><SheetHeader><SheetTitle>Side sheet</SheetTitle><SheetDescription>Room for a longer form, such as a new channel.</SheetDescription></SheetHeader></SheetContent>
        </Sheet>
        <Button variant="secondary" onClick={() => toast.success('Saved')}>Message</Button>
        <Button variant="secondary" onClick={() => toast.error('That did not work')}>Error message</Button>
      </Specimen>
    </>
  );
}
