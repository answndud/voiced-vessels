# 목소리로 빚는 그릇

![물레 위에 놓인, 쪽빛 끈으로 묶은 나무 상자](preview.jpg)

아침 햇빛이 드는 작업실에서, 목소리나 손으로 그릇을 빚어 누군가에게 보내는 웹 작품입니다.
[불 켜진 창문들](https://github.com/answndud/lit-windows)에 이은 두 번째 작업입니다.

1. **빚기**: 소리를 내면 크기가 너비가 되고, 음높이와 떨림이 결이 됩니다. 마이크 없이 손으로도 빚을 수 있습니다.
2. **굽기**: 유약을 골라 가마에 넣습니다. 구운 그릇에는 색을 바꾸고 그림을 그릴 수 있습니다.
3. **울리기**: 톡 치거나 훑으면 그 그릇의 모양에서 계산한 소리가 납니다.
4. **선물하기**: 링크를 받은 사람은 끈으로 묶인 나무 상자를 보게 됩니다. 끈을 풀면 그릇이 나옵니다.

## 목소리와 그릇은 어디로 가나요

목소리는 녹음하지도, 보내지도 않습니다. 기기 안에서 모양을 정하는 값만 뽑고 버립니다.
선물한 그릇은 링크의 `#` 뒤에 모두 담깁니다. 이 부분은 서버로 전송되지 않으며, 작품에는 저장하는 서버가 없습니다.
링크를 가진 사람은 누구나 그릇과 받는 사람 이름을 볼 수 있습니다.

작품 주소: <https://voiced-vessels.pages.dev/>

## 직접 열어 보기

빌드 과정이 없습니다. 이 폴더를 아무 웹 서버로나 띄우면 됩니다. 마이크는 `localhost`나 `https`에서만 켜집니다.

```bash
python3 -m http.server 8000
```

## 검사

```bash
npm install
npm test              # 모양과 주소 계산, 1초 안쪽
npm run test:page     # 실제 화면. Chrome 필요
node tools/bake.js    # 작업실의 가구나 빛을 바꿨을 때만: light/studio.bin을 다시 계산
npm run vendor        # three.js 판을 올리거나 새 기능을 쓸 때만
```

## 배포

```bash
npm run deploy        # 필요한 파일만 dist/에 모아 Cloudflare Pages에 올림
```

이미 보낸 선물 링크가 열리도록 주소는 바꾸지 않습니다.

## 쓴 것

- [three.js](https://threejs.org) (MIT, `vendor/three-LICENSE`)
- 장작불과 붓 소리는 직접 녹음했습니다. 나머지 소리와 모든 무늬는 코드로 계산합니다. ([sounds/README.md](sounds/README.md))
