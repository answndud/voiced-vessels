// 유약 다섯 가지. raw: 굽기 전의 탁한 색, 나머지는 구운 뒤의 성질
import { CELADON, glazeOf, linear } from './paint.js';

// special: [흰 붓질, 구리의 붉은 얼룩, 테두리의 적갈색, 가는 금]
export const PLAIN = [0, 0, 0, 1];
// net: 금이 이루는 그물의 촘촘함
const glaze = (name, raw, chip, rest) => ({ name, raw: linear(raw), chip, special: PLAIN, net: 3, warm: 0, ...rest });
export const GLAZES = [
  glaze('백자', '#f4f0e6', '#e3e6e4', { absorb: [0.085, 0.05, 0.036], base: [1.32, 1.32, 1.35], warm: 0.12, special: [0, 0, 0, 0] }),
  glaze('청자', '#cdc5b2', '#86a892', { ...CELADON }),
  glaze('분청', '#efe8d9', '#b9b6a8', { absorb: [0.2, 0.17, 0.24], base: [0.56, 0.56, 0.53], special: [1, 0, 0, 0.35], net: 6 }),
  glaze('흑유', '#8d5b48', '#1b1210', { absorb: [3.1, 3.7, 3.9], base: [0.72, 0.6, 0.5], special: [0, 0, 1, 0] }),
  glaze('진사', '#c4c8b9', '#8c2420', { absorb: [0.4, 0.5, 0.5], base: [1, 1, 1], special: [0, 1, 0, 0] }),
];
// 직접 고른 색도 같은 틀에 담는다
export const glazeFrom = hex => {
  if (!hex) return { special: PLAIN, net: 3, ...glazeOf(hex) };
  const [r, g, b] = linear(hex),
    light = Math.sqrt(0.3 * r + 0.59 * g + 0.11 * b);
  return { special: [0, 0, 0, 0.32 - 0.2 * light], net: 4, ...glazeOf(hex) }; // 밝은 색에서는 금이 도드라지므로 더 옅게
};
