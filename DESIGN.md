# 픽컷 · PICKCUT
한국어 애니 팬 투표를 위한 모바일 편집 디자인. 이름은 작품의 한 컷을 보고 내 선택을 남긴다는 뜻이다.

## 참고 화면과 적용
- [장송의 프리렌 공식 사이트](https://frieren-anime.jp/)의 키 비주얼처럼 작품 그림을 먼저 보여주고, 짧은 제목과 단일 행동을 겹친다.
- [귀멸의 칼날 애니 공식 포털](https://kimetsu.com/anime/)은 작품과 편별로 정보를 묶는다. 픽컷은 작품 탭과 모든 질문에 붙는 작품명으로 맥락을 유지한다.
- [모두의 랭킹의 내청코 페이지](https://ranking.net/rankings/best-oregairu-characters)처럼 선택과 그 이유를 같은 영역에서 읽는다. 픽컷에서는 득표 막대 아래에 짧은 이유를 둔다.

## 색·글자·구성
- 잉크 #182037 — 제목·선택지·본문. 종이 #FBFAF7 — 화면 바탕. 흰색 — 입력과 카드.
- 잉크 #182037 — 로고 바탕, 주요 버튼, 결과 막대. 버터 옐로 #F8E68E — 로고의 한 컷과 보조 버튼, 에디터 추천의 진입 버튼.
- 작품은 물빛, 라일락, 살구빛을 보조색으로 사용하고 작품명을 항상 함께 쓴다.
- 한국어 시스템 산세리프와 Pretendard, 영문 브랜드는 굵고 기울인 대문자. 제목은 짧은 행으로 끊고, 폭이 좁아지면 3열 카드를 1열로 전환한다.
- 44px 이상의 주요 조작 영역, 키보드 포커스 외곽선, 고대비 결과 수치, 모션 감소 설정 대응.
- 팬 투표 카드와 모바일 추천 배너는 기존 가로 일러스트를 참고해 내장 ImageGen으로 재구성한 정사각형 WebP를 사용한다.
- 데스크톱 추천 배너와 질문 상세에는 가로 일러스트를 사용한다. 외부 작품의 세로 포스터는 원본 비율로 표시한다.

## 카드 표지 생성 프롬프트

Use case: compositing. Edit this one existing Pickcut fan illustration into a new SQUARE 1:1 edge-to-edge editorial illustration for a phone-sized anime poll card. Recompose and extend the scene vertically to square, retaining the character designs, cel linework, subtle printed-paper grain and the reference mood. Do not crop, stretch or letterbox the old image. Keep all key faces and hair safely in the interior of the upper half, with generous breathing room above and beside them. The lower-left third should be darker, quieter environment or fabric where the real website can overlay text. The deliverable is artwork only, without any text, symbols, UI, borders, or watermarks.

- 귀멸의 칼날 — Keep the determined red-haired Tanjiro, checkerboard green haori, the existing sword pose and curling indigo water. Place his face slightly right of center around x60%, y37%, with the curving water framing the upper and left edges of the scene. Show head and shoulders with sky and water around them, framed a little wider than the original's face close-up. Retain the dark ink and turquoise wave colors, and calmer navy water at lower left.
- 장송의 프리렌 — Keep silver-haired Frieren with pointed ears and a white cloak, the purple wisteria, distant mountain landscape and castle. Place her complete head slightly right of center around x61%, y36%, with a quiet valley and mountain light on the left. Use a medium framing with her shoulders and hair taking up a moderate amount of the canvas. The bottom left is quiet indigo foliage and distant valley.
- 역시 내 청춘 러브코메디는 잘못됐다. — Keep both existing girls Yukino (long straight dark hair) and Yui (coral pink hair), their school uniforms and expressions, the warm classroom and sunset outside the window. Keep BOTH faces fully in the image, near x43% and x67%, y41%, comfortably inside the frame. Extend the room upwards and desk space downwards. Use a medium two-person shot, chest-up, with soft empty foreground and classroom shadows at the lower left.
