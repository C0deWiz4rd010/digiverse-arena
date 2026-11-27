import { removeWhiteBackground } from './flood-fill';

/** Builds a w×h RGBA buffer from a char map: '.' white, '#' black outline, 'o' orange body, 'w' white. */
function image(rows: string[]): { data: Uint8ClampedArray; w: number; h: number } {
  const h = rows.length;
  const w = rows[0].length;
  const data = new Uint8ClampedArray(w * h * 4);
  const colors: Record<string, number[]> = {
    '.': [255, 255, 255],
    w: [252, 252, 252],
    '#': [0, 0, 0],
    o: [240, 160, 20],
  };
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const [r, g, b] = colors[ch];
      data.set([r, g, b, 255], (y * w + x) * 4);
    }),
  );
  return { data, w, h };
}

const alphaAt = (img: { data: Uint8ClampedArray; w: number }, x: number, y: number) =>
  img.data[(y * img.w + x) * 4 + 3];

describe('removeWhiteBackground', () => {
  it('removes border-connected white but keeps enclosed white', () => {
    const img = image([
      '.......',
      '.#####.',
      '.#oww#.',
      '.#ooo#.',
      '.#####.',
      '.......',
    ]);
    const result = removeWhiteBackground(img.data, img.w, img.h);
    expect(alphaAt(img, 0, 0)).toBe(0);
    expect(alphaAt(img, 6, 5)).toBe(0);
    expect(alphaAt(img, 3, 2)).toBe(255); // enclosed white "eye"
    expect(alphaAt(img, 2, 3)).toBe(255); // body
    expect(alphaAt(img, 1, 1)).toBe(255); // outline
    expect(result.removedRatio).toBeCloseTo(22 / 42, 2);
  });

  it('reports near-total removal for an all-white image', () => {
    const img = image(['....', '....']);
    expect(removeWhiteBackground(img.data, img.w, img.h).removedRatio).toBe(1);
  });
});
