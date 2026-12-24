"use client"

import React from 'react';
import * as SliderPrimitive from '@radix-ui/react-slider';

/**
 * The earnings widget's market-cap floor: one small slider from $10B to
 * $500B+ on an exponential scale (equal travel per ×, so $10B→$50B gets as
 * much room as $100B→$500B). Positions 0–100 map to `capAtPosition`; a
 * position within a step of a tick snaps to it. The ticks are not drawn: the
 * slider sits small in the widget header.
 */

const MIN_CAP_B = 10;
const MAX_CAP_B = 500;
const TICKS_B = [10, 50, 100, 250, 500];
const SNAP = 2.5;

export const DEFAULT_CAP_POSITION = positionOfCap(100);

export function positionOfCap(capB: number): number {
  return (100 * Math.log(capB / MIN_CAP_B)) / Math.log(MAX_CAP_B / MIN_CAP_B);
}

function niceCap(capB: number): number {
  const step = capB >= 100 ? 10 : 5;
  return Math.round(capB / step) * step;
}

/** The floor in billions at a slider position, snapped to a tick or a round number. */
export function capAtPosition(position: number): number {
  const tick = TICKS_B.find((t) => Math.abs(positionOfCap(t) - position) <= SNAP);
  if (tick != null) return tick;
  return niceCap(MIN_CAP_B * Math.pow(MAX_CAP_B / MIN_CAP_B, position / 100));
}

export function formatCapFloor(capB: number): string {
  return capB >= MAX_CAP_B ? `$${MAX_CAP_B}B+` : `≥ $${capB}B`;
}

interface CapSliderProps {
  position: number;
  onChange: (position: number) => void;
}

/** Compact: the floor's label and a short track, sized for the widget header. */
export function EarningsCapSlider({ position, onChange }: CapSliderProps) {
  const cap = capAtPosition(position);
  return (
    <div className="flex items-center gap-2 shrink-0">
      <span className="text-[11px] font-semibold text-muted-foreground font-mono whitespace-nowrap">
        {formatCapFloor(cap)}
      </span>
      <SliderPrimitive.Root
        value={[position]}
        min={0}
        max={100}
        step={0.5}
        onValueChange={([p]) => onChange(p)}
        aria-label="Minimum market cap"
        className="relative flex w-24 touch-none select-none items-center h-4"
      >
        <SliderPrimitive.Track className="relative h-1 w-full grow overflow-hidden rounded-full bg-hover">
          <SliderPrimitive.Range className="absolute h-full bg-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-valuetext={formatCapFloor(cap)}
          className="block h-3 w-3 rounded-full border-2 border-primary bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </SliderPrimitive.Root>
    </div>
  );
}
