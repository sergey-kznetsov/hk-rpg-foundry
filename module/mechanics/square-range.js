/* Copyright © 2026 Sergey Kuznetsov. All rights reserved. See LICENSE. */
// RUS v1.8 p. 116: measure occupied squares, with a diagonal counting as one.
export const squareCellDistance = (a, b) => Math.max(Math.abs(a.i - b.i), Math.abs(a.j - b.j));

export function occupiedSquareCells(token) {
  return (token?.document?.getOccupiedGridSpaceOffsets?.() ?? [])
    .filter(cell => Number.isSafeInteger(cell?.i) && Number.isSafeInteger(cell?.j));
}

export function squareTokenDistance(caster, target) {
  if (!caster?.document || !target?.document || caster.document.elevation !== target.document.elevation) return null;
  const from = occupiedSquareCells(caster);
  const to = occupiedSquareCells(target);
  if (!from.length || !to.length) return null;
  return Math.min(...from.flatMap(a => to.map(b => squareCellDistance(a, b))));
}

export function tokenDistanceInSpaces(grid, caster, target) {
  if (!grid || grid.isGridless || !caster || !target) return null;
  if (grid.isSquare) {
    const distance = squareTokenDistance(caster, target);
    if (distance !== null) return distance;
  }
  if (!(grid.distance > 0) || !caster.center || !target.center) return null;
  const origin = { ...caster.center, elevation: caster.document?.elevation ?? 0 };
  const destination = { ...target.center, elevation: target.document?.elevation ?? 0 };
  const distance = grid.measurePath?.([origin, destination])?.distance;
  return Number.isFinite(distance) && distance >= 0 ? distance / grid.distance : null;
}
