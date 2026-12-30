import type { MilliUnit, Paisa } from '../types/domain';

/**
 * Money & Quantity Utilities
 *
 * All money is stored as integer minor units (PKR paisa: Rs. 1,000.50 = 100050).
 * All inventory quantities are stored as integer milli-units (1.000 unit = 1000).
 */

export function rupeesToPaisa(rupees: number | string): Paisa {
  const num = typeof rupees === 'string' ? Number(rupees.replace(/,/g, '').trim()) : rupees;
  if (!Number.isFinite(num)) {
    throw new Error('Invalid monetary amount');
  }
  return Math.round(num * 100);
}

export function paisaToRupees(paisa: Paisa): number {
  return paisa / 100;
}

export function formatPKR(
  paisa: Paisa,
  options?: { symbol?: string; showDecimals?: boolean; signed?: boolean }
): string {
  const symbol = options?.symbol ?? 'Rs.';
  const showDecimals = options?.showDecimals ?? (paisa % 100 !== 0);
  const isNegative = paisa < 0;
  const absRupees = Math.abs(paisa) / 100;

  const formatted = absRupees.toLocaleString('en-PK', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });

  if (isNegative) {
    return `-${symbol} ${formatted}`;
  }
  if (options?.signed && paisa > 0) {
    return `+${symbol} ${formatted}`;
  }
  return `${symbol} ${formatted}`;
}

export function unitsToMilli(units: number | string): MilliUnit {
  const num = typeof units === 'string' ? Number(units.replace(/,/g, '').trim()) : units;
  if (!Number.isFinite(num)) {
    throw new Error('Invalid quantity');
  }
  return Math.round(num * 1000);
}

export function milliToUnits(milli: MilliUnit): number {
  return milli / 1000;
}

export function formatQuantity(milli: MilliUnit, unit: string): string {
  const val = milli / 1000;
  const formatted = Number.isInteger(val) ? String(val) : val.toFixed(3).replace(/\.?0+$/, '');
  return `${formatted} ${unit}`;
}

/**
 * Computes weighted average cost in paisa per 1.000 unit using exact integer rounding.
 */
export function calculateWeightedAvgCostPaisa(
  oldStockMilli: MilliUnit,
  oldWacPaisa: Paisa,
  addedQtyMilli: MilliUnit,
  addedUnitPricePaisa: Paisa
): Paisa {
  const totalStockMilli = oldStockMilli + addedQtyMilli;
  if (totalStockMilli <= 0) return 0;
  const totalValue = oldStockMilli * oldWacPaisa + addedQtyMilli * addedUnitPricePaisa;
  return Math.round(totalValue / totalStockMilli);
}

/**
 * Computes line cost for milli-unit quantity at paisa-per-unit price.
 */
export function calculateMilliCostPaisa(quantityMilli: MilliUnit, unitPricePaisa: Paisa): Paisa {
  return Math.round((quantityMilli * unitPricePaisa) / 1000);
}
