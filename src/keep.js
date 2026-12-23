import { decode, encode } from './code.js';

// 굽기 전의 그릇도 잃지 않게 이 탭에 적어 둔다. 다시 빚기를 누르거나 새로고침해도 이어서 할 수 있다
export const clay = {
  read() {
    try {
      return decode(sessionStorage.getItem('clay') || '');
    } catch {
      return null;
    }
  },
  keep(voice, spoken) {
    try {
      sessionStorage.setItem('clay', encode({ voice, glaze: 1, spoken }));
    } catch {} // 저장을 막아 둔 브라우저에서는 이어서 하기만 없다
  },
  drop() {
    try {
      sessionStorage.removeItem('clay');
    } catch {}
  },
};
