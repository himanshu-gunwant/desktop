import { describe, expect, it } from 'vitest';
import {
  computeUsableArea,
  countLeaves,
  findDirectionalNeighbor,
  insertIntoBsp,
  removeFromBsp,
  resizeBspBranch,
  solveBspLayout,
  swapInBsp,
} from '@/core/wm/bsp';

describe('Hyprland BSP Dwindle solver', () => {
  const usable = computeUsableArea(1920, 1080, [60, 10, 10, 10]);

  it('matches exact reserved geometry on eDP-1 (1920x1080, reserved 60 10 10 10)', () => {
    expect(usable).toEqual({ x: 60, y: 10, width: 1850, height: 1060 });
  });

  it('applies singleWindowGapsOut (20px) on a solo tiled window in normal workspace', () => {
    const tree = insertIntoBsp(null, 'w1', null);
    const rects = solveBspLayout(tree, usable, 5, 10, 20, false);
    // 60 + 20 = 80; 10 + 20 = 30; 1850 - 40 = 1810; 1060 - 40 = 1020
    expect(rects.w1).toEqual({ x: 80, y: 30, width: 1810, height: 1020 });
  });

  it('applies gaps_out (10px) on special workspaces even with 1 window', () => {
    const tree = insertIntoBsp(null, 'w1', null);
    const rects = solveBspLayout(tree, usable, 5, 10, 20, true);
    expect(rects.w1).toEqual({ x: 70, y: 20, width: 1830, height: 1040 });
  });

  it('splits horizontally then vertically without overlap and preserves gaps_in', () => {
    let tree = insertIntoBsp(null, 'w1', null);
    tree = insertIntoBsp(tree, 'w2', 'w1', { x: 80, y: 30, width: 1810, height: 1020 });
    let rects = solveBspLayout(tree, usable, 5, 10, 20, false);

    expect(rects.w1.x).toBe(70);
    expect(rects.w2.x).toBe(rects.w1.x + rects.w1.width + 10);
    expect(rects.w1.width + rects.w2.width + 10).toBe(1830);

    // Split w2 vertically since w2 height (1040) > width (910)
    tree = insertIntoBsp(tree, 'w3', 'w2', rects.w2);
    expect(countLeaves(tree)).toBe(3);
    rects = solveBspLayout(tree, usable, 5, 10, 20, false);

    expect(rects.w3.y).toBe(rects.w2.y + rects.w2.height + 10);
    expect(rects.w2.height + rects.w3.height + 10).toBe(1040);
  });

  it('supports resizing split ratio, swapping, directional neighbor lookup, and removal', () => {
    let tree: import('@/core/contracts').BspNode | null = insertIntoBsp(null, 'w1', null);
    tree = insertIntoBsp(tree, 'w2', 'w1', { x: 80, y: 30, width: 1810, height: 1020 });
    tree = resizeBspBranch(tree, 'w1', 10, 0);
    let rects = solveBspLayout(tree, usable, 5, 10, 20, false);
    expect(rects.w1.width).toBeGreaterThan(rects.w2.width);
    expect(findDirectionalNeighbor(rects, 'w1', 'right')).toBe('w2');

    tree = swapInBsp(tree, 'w1', 'w2');
    rects = solveBspLayout(tree, usable, 5, 10, 20, false);
    expect(rects.w2.x).toBeLessThan(rects.w1.x);

    tree = removeFromBsp(tree, 'w2');
    expect(countLeaves(tree)).toBe(1);
    rects = solveBspLayout(tree, usable, 5, 10, 20, false);
    expect(rects.w1).toEqual({ x: 80, y: 30, width: 1810, height: 1020 });
  });
});
