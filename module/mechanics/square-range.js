/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 p. 116: measure occupied squares, with a diagonal counting as one.
export const squareCellDistance = (a, b) => Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j));

export function occupiedSquareCells(token) {
  return (token.document?.getOccupiedGridSpaceOffsets?.() ?? [])
    .filter(cell => Number.isSafeInteger(cell?.i) && Number.isSafeInteger(cell?.j));
}

export function squareTokenDistance(caster, target) {
  if (caster.document.elevation !== target.document.elevation) return null;
  const from = occupiedSquareCells(caster);
  const to = occupiedSquareCells(target);
  if (!from.length || !to.length) return null;
  return Math.min(...from.flatMap(a => to.map(b => squareCellDistance(a, b))));
}
