// 여러 파일이 함께 보고 바꾸는 값. 한 파일에서만 쓰는 값은 그 파일에 둔다.
export const state = {
  /* 흐름: 단계의 이름은 stages.js에 있다 */
  phase: 'start',
  waited: 0, // 이 단계에서 지난 시간
  free: false, // 마무리: 다듬어 준다 / 빚은 그대로 둔다
  got: false, // 선물 받은 그릇인지
  spoken: false, // 목소리로 빚은 그릇인지
  muted: false, // 소리를 스스로 끈 적이 있으면 저절로 켜지 않는다

  /* 빚기 */
  mic: null,
  take: null, // 지금까지 들은 것
  hands: null,
  grown: null, // 손질할 때: { t, laid, to, u }

  /* 흙 */
  goal: null, // 바라는 모양
  from: null, // 손길이 지나가기 전의 모양
  hand: 9, // 손길이 지나간 높이. 1을 넘으면 끝
  settled: false,
  breathing: 0,
  pulse: 0,

  /* 굽기 */
  kiln: null, // { t: 지난 시간, quick: 건너뛰는 중 }
  fired: false,
  glaze: 0, // 구워진 정도
  dry: 0, // 흙이 마른 정도
  trim: 0, // 굽을 깎은 정도

  /* 만지기 */
  turning: 0.9, // 도는 빠르기
  drag: null,
  touch: null, // 누른 자리. 그대로 떼면 치고, 세로로 움직이면 훑는다
  stroke: null, // 그리는 중이면 붓의 마지막 자리

  parcel: null, // 상자가 놓여 있을 때: { at: 열린 정도(초), to: 가야 할 곳, turn: 상자가 놓인 각도 }
};
