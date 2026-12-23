// 미리 계산한 빛을 담은 파일(light/studio.bin). 점마다 네 값을, 바로 앞 점과의 차이로 바꾸고 위아래 바이트를 갈라 gzip으로 묶는다.
// 이렇게 하면 그대로 묶을 때의 절반쯤이 된다. 끝의 세 자리는 버린다(밝기 오차 0.4% 이하)
const DROP = 3;
// half: Uint16Array(반정밀도 실수). gzip으로 묶기 전의 바이트를 돌려준다
export function packLight(half) {
  const n = half.length,
    out = new Uint8Array(n * 2),
    q = Uint16Array.from(half, v => Math.min(0x7bff >> DROP, Math.round(v / 2 ** DROP)));
  for (let i = 0; i < n; i++) {
    const d = q[i] - (i > 3 ? q[i - 4] : 0),
      z = (d << 1) ^ (d >> 31);
    out[i] = z;
    out[i + n] = z >> 8;
  }
  return out;
}
export function unpackLight(bytes) {
  const n = bytes.length / 2,
    out = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const z = bytes[i] | (bytes[i + n] << 8);
    out[i] = ((z >> 1) ^ -(z & 1)) + (i > 3 ? out[i - 4] : 0);
  }
  return out.map(v => v << DROP);
}
