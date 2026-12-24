/**
 * Type definitions for option service
 */

export interface ParsedOption {
  main: string;             // Underlying symbol
  expiration: string;       // Formatted expiration date
  expirationDate: Date;     // Date object for further manipulation
  optionType: string;       // "Call" or "Put"
  strike: string;           // Strike price formatted as decimal
  raw: string;              // Original symbol
  typeCode: string;         // "C" or "P"
  strikeRaw: string;        // Raw strike value
}
