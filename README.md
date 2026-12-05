# 픽컷
세 작품의 애니 질문에 비회원으로 투표하고, 선택한 이유를 나누는 모바일 웹.

[픽컷에서 투표하기](https://pickcut.vercel.app)

## 실행
Node.js 24에서 `npm start`. 기본 주소는 http://127.0.0.1:4387 이다. HOST와 PORT 환경 변수로 변경한다. 투표·이유·질문은 서버의 data/pickcut.sqlite에 보관한다. PICKCUT_DATA로 경로를 지정할 수 있다. HTTPS 배포에서는 PICKCUT_HTTPS=1을 설정한다.

신고 목록은 `node server.mjs reports`, 신고 대상 숨김은 `node server.mjs hide 신고번호`로 처리한다. 브라우저 식별 쿠키가 바뀌면 이전 익명 작성 권한을 복구할 수 없다. 스레드 계정을 연결할 필요는 없다.

색상·컴포넌트·참고 서비스는 DESIGN.md에 있다.

## 작품 검색
작품 선택에는 AniList의 공개 GraphQL API를 사용한다. 질문을 등록할 때 서버가 선택된 AniList ID를 확인한다. 같은 ID는 동일한 작품이며 시즌과 극장판은 AniList의 개별 항목을 따른다. 한국어 검색은 저장소에 포함된 Wikidata 한국어 작품명·별칭 색인에서 띄어쓰기를 무시하고 AniList ID를 찾는다. 동명의 원작을 각색한 경우 영어 또는 일본어 제목이 일치하는 원작의 한국어 이름도 검색에 포함한다. 검색 결과의 연도·형식·표지는 AniList에서 확인한다. 애니시아 편성표의 작품명도 조회한 뒤 원제와 방영 연도가 일치하는 AniList 항목에 연결한다. 편성표에서 원제나 연도를 확인할 수 없을 때는 영문 제목이나 일본어 원제로도 검색할 수 있다. 진격거·귀칼·내청코 등의 별칭은 anime-catalog.mjs에 보강했다.

기존 세 작품의 내부 ID와 편집 표지는 유지한다. 새 작품은 AniList 제목·표지를 사용하며 이미지 로드 실패 시 기본 표지가 나온다. AniList 조회에는 API 키가 필요하지 않다. [카탈로그](https://docs.anilist.co/guide/introduction) · [API 이용 조건](https://docs.anilist.co/guide/terms-of-use)

한국어 색인은 [Wikidata의 AniList anime ID](https://www.wikidata.org/wiki/Property:P8729)를 기준으로 생성한다([CC0](https://www.wikidata.org/wiki/Wikidata:Licensing)). 저장소 루트에서 `node scripts/refresh-korean-titles.mjs`로 갱신한 뒤 서버를 재시작한다.

한국어 검색에 TMDB를 포함하려면 서버 환경 변수 또는 Git에서 제외되는 `data/tmdb.env`에 `TMDB_READ_ACCESS_TOKEN`을 설정하고 `npm start`로 실행한다. 일본 애니메이션으로 분류된 결과만 원제·연도·형식으로 AniList와 대조한다. 특별편은 TMDB 시즌 0의 일본어 회차명과 방영일을 AniList의 본편 연관 작품과 대조한다. `node --env-file-if-exists=data/tmdb.env scripts/compare-tmdb.mjs`로 실행 중인 픽컷과 TMDB의 한국어 검색 결과를 비교할 수 있다.

## Vercel 배포
Vercel은 조직 저장소의 `main`에 푸시하면 운영 환경을 자동 배포한다. Turso 데이터베이스의 `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`을 운영 환경에 연결한다. `TMDB_READ_ACCESS_TOKEN`도 운영 환경에 설정한다. 처음 요청에서 데이터베이스 테이블과 기본 질문 6개를 준비한다. 운영 질문과 투표는 Turso에 저장한다. 로컬 실행은 SQLite를 사용한다.

## Google 검색 등록
배포 후 Google Search Console에서 `pickcut.click` 도메인 소유권을 확인하고 `https://pickcut.click/sitemap.xml`을 제출한다. 사이트맵에는 홈과 공개 비스포일러 투표가 자동으로 들어간다. 숨김 상태의 투표는 제외되며, 스포일러 투표와 질문 만들기 화면은 `noindex`로 표시한다. `https://pickcut.click/robots.txt`에서도 사이트맵 위치를 안내한다.
