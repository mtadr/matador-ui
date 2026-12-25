"use client"

import React from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { dteFromOcc } from "@/utils/position-metrics"

interface Option {
  id: number;
  symbol: string;
  option_type: string;
  strike_price: number;
  bid_price: number;
  ask_price: number;
  volume?: number;
  open_interest?: number;
  streamer_symbol: string;
}

interface OptionsChainProps {
  options: Option[];
  orderSymbols: string[];
  /** When the prices were read. */
  asOf: Date;
  onOptionSelect: (option: Option) => void;
}

export function OptionsChain({ options, orderSymbols, asOf, onOptionSelect }: OptionsChainProps) {
  const calls = options.filter(option => option.option_type === 'call').sort((a, b) => a.strike_price - b.strike_price);
  const puts = options.filter(option => option.option_type === 'put').sort((a, b) => a.strike_price - b.strike_price);

  const isHighlighted = (option: Option) => {
    return orderSymbols.includes(option.symbol);
  };

  // Get all unique strike prices
  const allStrikes = Array.from(new Set([...calls.map(c => c.strike_price), ...puts.map(p => p.strike_price)])).sort((a, b) => a - b);

  // Create a map for quick lookup
  const callsMap = new Map(calls.map(c => [c.strike_price, c]));
  const putsMap = new Map(puts.map(p => [p.strike_price, p]));

  // Days to the series' expiration in ET calendar days, from the first
  // option's OCC symbol. Never from the date parsed as UTC midnight.
  const firstSymbol = calls[0]?.symbol ?? puts[0]?.symbol;
  const dte = firstSymbol ? dteFromOcc(firstSymbol, asOf) : null;

  return (
    <div className="w-full overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead className="h-8 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-card-sub py-1 md:py-2 px-1 md:px-4">Bid</TableHead>
            <TableHead className="h-8 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-card-sub py-1 md:py-2 px-1 md:px-4">Ask</TableHead>
            <TableHead className="h-8 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-card-sub py-1 md:py-2 px-1 md:px-4">Strike</TableHead>
            <TableHead className="h-8 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-card-sub py-1 md:py-2 px-1 md:px-4">Bid</TableHead>
            <TableHead className="h-8 text-center text-[11px] font-semibold uppercase tracking-[0.08em] text-card-sub py-1 md:py-2 px-1 md:px-4">Ask</TableHead>
          </TableRow>
          <TableRow className="border-0 hover:bg-transparent h-5 md:h-6">
            <TableHead colSpan={2} className="text-center font-bold tracking-[0.1em] text-primary py-0 h-5 md:h-6 text-[11px] px-1">CALLS</TableHead>
            <TableHead className="text-center py-0 h-5 md:h-6 font-mono font-medium text-meta text-card-sub px-1">{dte === null ? '' : `${dte}d`}</TableHead>
            <TableHead colSpan={2} className="text-center font-bold tracking-[0.1em] text-destructive py-0 h-5 md:h-6 text-[11px] px-1">PUTS</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {allStrikes.length > 0 ? (
            allStrikes.map((strike) => {
              const call = callsMap.get(strike);
              const put = putsMap.get(strike);
              const isStrikeHighlighted = (call && isHighlighted(call)) || (put && isHighlighted(put));

              const cellBase =
                "text-center cursor-pointer py-1.5 md:py-3 px-1 md:px-4 font-mono text-xs md:text-sm transition-colors group-hover:bg-hover first:rounded-l-xl last:rounded-r-xl";
              const highlightTint = "bg-[rgba(62,215,140,0.10)]";
              return (
                <TableRow key={strike} className="group border-0 hover:bg-transparent">
                  {/* Call Bid */}
                  <TableCell
                    className={`${cellBase} text-[#b7e9d2] ${call && isHighlighted(call) ? highlightTint : ""}`}
                    onClick={() => call && onOptionSelect(call)}
                  >
                    {call ? call.bid_price.toFixed(2) : '-'}
                  </TableCell>
                  {/* Call Ask */}
                  <TableCell
                    className={`${cellBase} text-[#b7e9d2] ${call && isHighlighted(call) ? highlightTint : ""}`}
                    onClick={() => call && onOptionSelect(call)}
                  >
                    {call ? call.ask_price.toFixed(2) : '-'}
                  </TableCell>
                  {/* Strike Price */}
                  <TableCell className={`text-center py-1.5 md:py-3 px-1 md:px-4 font-mono font-bold text-xs md:text-sm transition-colors group-hover:bg-hover ${isStrikeHighlighted ? highlightTint : ""}`}>{strike}</TableCell>
                  {/* Put Bid */}
                  <TableCell
                    className={`${cellBase} text-[#f0b9c6] ${put && isHighlighted(put) ? highlightTint : ""}`}
                    onClick={() => put && onOptionSelect(put)}
                  >
                    {put ? put.bid_price.toFixed(2) : '-'}
                  </TableCell>
                  {/* Put Ask */}
                  <TableCell
                    className={`${cellBase} text-[#f0b9c6] ${put && isHighlighted(put) ? highlightTint : ""}`}
                    onClick={() => put && onOptionSelect(put)}
                  >
                    {put ? put.ask_price.toFixed(2) : '-'}
                  </TableCell>
                </TableRow>
              );
            })
          ) : (
            <TableRow className="border-0 hover:bg-transparent">
              <TableCell colSpan={5} className="text-center text-xs md:text-sm text-muted-foreground">No options available</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

