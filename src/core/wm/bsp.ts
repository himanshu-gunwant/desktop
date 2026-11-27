import type { BspNode, Rect, SplitAxis } from '@/core/contracts';

let splitSeq = 0;

export function countLeaves(node: BspNode | null): number {
  if (!node) return 0;
  if (node.type === 'leaf') return 1;
  return countLeaves(node.first) + countLeaves(node.second);
}

export function collectLeafIds(node: BspNode | null, out: string[] = []): string[] {
  if (!node) return out;
  if (node.type === 'leaf') {
    out.push(node.windowId);
    return out;
  }
  collectLeafIds(node.first, out);
  collectLeafIds(node.second, out);
  return out;
}

export function insertIntoBsp(
  root: BspNode | null,
  newWindowId: string,
  focusedWindowId: string | null,
  focusedRect?: Rect,
): BspNode {
  if (!root) {
    return { type: 'leaf', windowId: newWindowId };
  }

  const targetId = focusedWindowId && collectLeafIds(root).includes(focusedWindowId)
    ? focusedWindowId
    : collectLeafIds(root).at(-1)!;

  const replaceLeaf = (node: BspNode): BspNode => {
    if (node.type === 'leaf') {
      if (node.windowId !== targetId) return node;
      const axis: SplitAxis = focusedRect && focusedRect.height > focusedRect.width ? 'y' : 'x';
      return {
        type: 'split',
        id: `split-${++splitSeq}`,
        axis,
        ratio: 0.5,
        first: { type: 'leaf', windowId: node.windowId },
        second: { type: 'leaf', windowId: newWindowId },
      };
    }
    return {
      ...node,
      first: replaceLeaf(node.first),
      second: replaceLeaf(node.second),
    };
  };

  return replaceLeaf(root);
}

export function removeFromBsp(root: BspNode | null, windowId: string): BspNode | null {
  if (!root) return null;
  if (root.type === 'leaf') {
    return root.windowId === windowId ? null : root;
  }

  const nextFirst = removeFromBsp(root.first, windowId);
  const nextSecond = removeFromBsp(root.second, windowId);

  if (!nextFirst && !nextSecond) return null;
  if (!nextFirst) return nextSecond;
  if (!nextSecond) return nextFirst;

  return {
    ...root,
    first: nextFirst,
    second: nextSecond,
  };
}

export function swapInBsp(root: BspNode | null, idA: string, idB: string): BspNode | null {
  if (!root || idA === idB) return root;
  const swap = (node: BspNode): BspNode => {
    if (node.type === 'leaf') {
      if (node.windowId === idA) return { type: 'leaf', windowId: idB };
      if (node.windowId === idB) return { type: 'leaf', windowId: idA };
      return node;
    }
    return { ...node, first: swap(node.first), second: swap(node.second) };
  };
  return swap(root);
}

export function resizeBspBranch(
  root: BspNode | null,
  windowId: string,
  deltaXPercent: number,
  deltaYPercent: number,
): BspNode | null {
  if (!root || root.type === 'leaf') return root;

  const contains = (node: BspNode, id: string): boolean => {
    if (node.type === 'leaf') return node.windowId === id;
    return contains(node.first, id) || contains(node.second, id);
  };

  const adjust = (node: BspNode): BspNode => {
    if (node.type === 'leaf') return node;

    const inFirst = contains(node.first, windowId);
    const inSecond = contains(node.second, windowId);
    if (!inFirst && !inSecond) return node;

    let ratio = node.ratio;
    const delta = node.axis === 'x' ? deltaXPercent / 100 : deltaYPercent / 100;
    if (delta !== 0) {
      const childContains =
        (node.axis === 'x' && deltaXPercent !== 0) || (node.axis === 'y' && deltaYPercent !== 0);
      if (childContains) {
        // Adjust nearest matching axis split
        const sign = inFirst ? 1 : -1;
        ratio = Math.min(0.85, Math.max(0.15, ratio + delta * sign));
      }
    }

    return {
      ...node,
      ratio,
      first: adjust(node.first),
      second: adjust(node.second),
    };
  };

  return adjust(root);
}

export interface LayoutUsableArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function computeUsableArea(
  viewportWidth: number,
  viewportHeight: number,
  reserved: [number, number, number, number], // [left, top, right, bottom]
): LayoutUsableArea {
  const [left, top, right, bottom] = reserved;
  return {
    x: left,
    y: top,
    width: Math.max(240, viewportWidth - left - right),
    height: Math.max(200, viewportHeight - top - bottom),
  };
}

export function solveBspLayout(
  root: BspNode | null,
  usableArea: LayoutUsableArea,
  gapsIn: number,
  gapsOut: number,
  singleWindowGapsOut: number,
  isSpecialWorkspace = false,
): Record<string, Rect> {
  const result: Record<string, Rect> = {};
  if (!root) return result;

  const leafCount = countLeaves(root);
  if (leafCount === 0) return result;

  const effectiveOut = !isSpecialWorkspace && leafCount === 1 ? singleWindowGapsOut : gapsOut;

  const rootRect: Rect = {
    x: Math.round(usableArea.x + effectiveOut),
    y: Math.round(usableArea.y + effectiveOut),
    width: Math.max(120, Math.round(usableArea.width - effectiveOut * 2)),
    height: Math.max(100, Math.round(usableArea.height - effectiveOut * 2)),
  };

  const walk = (node: BspNode, box: Rect) => {
    if (node.type === 'leaf') {
      result[node.windowId] = box;
      return;
    }

    const totalGap = gapsIn * 2;
    if (node.axis === 'x') {
      const avail = Math.max(100, box.width - totalGap);
      const firstW = Math.round(avail * node.ratio);
      const secondW = Math.max(60, avail - firstW);
      walk(node.first, {
        x: box.x,
        y: box.y,
        width: firstW,
        height: box.height,
      });
      walk(node.second, {
        x: box.x + firstW + totalGap,
        y: box.y,
        width: secondW,
        height: box.height,
      });
    } else {
      const avail = Math.max(80, box.height - totalGap);
      const firstH = Math.round(avail * node.ratio);
      const secondH = Math.max(60, avail - firstH);
      walk(node.first, {
        x: box.x,
        y: box.y,
        width: box.width,
        height: firstH,
      });
      walk(node.second, {
        x: box.x,
        y: box.y + firstH + totalGap,
        width: box.width,
        height: secondH,
      });
    }
  };

  walk(root, rootRect);
  return result;
}

export function findDirectionalNeighbor(
  rects: Record<string, Rect>,
  currentId: string,
  direction: 'left' | 'right' | 'up' | 'down',
): string | null {
  const cur = rects[currentId];
  if (!cur) return null;

  const cx = cur.x + cur.width / 2;
  const cy = cur.y + cur.height / 2;

  let bestId: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const [id, r] of Object.entries(rects)) {
    if (id === currentId) continue;
    const rx = r.x + r.width / 2;
    const ry = r.y + r.height / 2;

    const dx = rx - cx;
    const dy = ry - cy;

    let valid = false;
    let primaryDist = 0;
    let secondaryDist = 0;

    if (direction === 'left' && dx < -4) {
      valid = true;
      primaryDist = -dx;
      secondaryDist = Math.abs(dy);
    } else if (direction === 'right' && dx > 4) {
      valid = true;
      primaryDist = dx;
      secondaryDist = Math.abs(dy);
    } else if (direction === 'up' && dy < -4) {
      valid = true;
      primaryDist = -dy;
      secondaryDist = Math.abs(dx);
    } else if (direction === 'down' && dy > 4) {
      valid = true;
      primaryDist = dy;
      secondaryDist = Math.abs(dx);
    }

    if (valid) {
      const score = primaryDist + secondaryDist * 2;
      if (score < bestScore) {
        bestScore = score;
        bestId = id;
      }
    }
  }

  return bestId;
}
