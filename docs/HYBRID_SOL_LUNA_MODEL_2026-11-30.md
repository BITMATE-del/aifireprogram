# AI 투자토론 — Sol/Luna 혼합형 모델 적용 (2026-11-30)

## 적용된 모델 역할
- 중앙 디렉터, 초기 발언 재검토, 동료 AI 후속 발언 재검토: `gpt-6.1-sol`
- Sol이 선택한 계정의 실제 발언 문장: `gpt-6-luna`
- 일반 참여자 전문가 말투·반복 어미 보정: `gpt-6-luna`

## 설정 및 롤백
Railway **웹/API 서비스** 환경변수:
```ini
OPENAI_DIRECTOR_MODEL=gpt-6.1-sol
OPENAI_CHAT_MODEL=gpt-6-luna
OPENAI_REWRITE_MODEL=gpt-6-luna
```
미설정 시에도 이 역할별 기본값을 사용한다. 이전 `OPENAI_MODEL`은 명시적으로 운영하는 레거시 단일 모델 override로만 사용한다. 신규 역할별 변수가 우선한다. 문제 발생 시 역할별 환경변수를 호환되는 이전 모델로 조정할 수 있으나, 기존 대화/지갑/그룹 데이터는 변경하지 않는다.

## 모델별 Chat Completions 호환
`lib/ai-model-routing.ts`가 모델별 `response_format: {type:"json_object"}`, `max_completion_tokens`, `reasoning_effort`를 표준화한다.
- Sol: `reasoning_effort:"low"`, `max_completion_tokens` 3200(최초), 1800/1600(재평가).
- Luna: `reasoning_effort:"none"`, `max_completion_tokens` 850(발언), 600(보정).
- 추론 모델에는 `temperature`를 보내지 않는다.
- 레거시 GPT-4o-mini 등에는 기존 샘플링 파라미터를 사용할 수 있다.
- 이유 있는 재검토에만 추가 호출한다. 대화 강제 생성 없음.

## 처리 흐름
1. Sol: 그룹 발제·기억·개별 페르소나·실제 사람 발언을 기반으로 `silent|reply` 및 `speakerId` 결정.
2. 필요한 경우 Sol의 두 번째 평가. 이전의 예민도, 중복, 그룹 텀, 실제 사람 우선, 최대 턴 제한을 변경하지 않음.
3. Sol이 선정한 정확히 그 한 계정의 대화 문장을 Luna가 생성. `speakerId`와 `intent`는 **Sol 결과 유지**.
4. 기존 `receiver-voice`, 문장 중복/말투 검수에 걸리면 Luna에서 재작성. 부적절한 텍스트는 전송하지 않음.
5. Luna 모델 호출 장애 시 **Sol 초안으로 임의 발송하지 않고 오류 응답**. Telegram 워커는 기존에 승인된 큐만 전송.
6. Telegram ACK, 그룹별 운영 설정 및 라이선스 작업공간 구분 유지.

## 사용 비용 기록
`lib/ai-usage.ts`의 공개 요금(표준, 1백만 토큰당 USD):
- `gpt-6.1-sol`: 일반 입력 2.00, 캐시 입력 0.10, 출력 10.00.
- `gpt-6-luna`: 일반 입력 0.10, 캐시 입력 0.01, 출력 0.50.

모델 응답이 제공한 `prompt_tokens`, `completion_tokens`, `prompt_tokens_details.cached_tokens`를 기록한다. 출력 토큰에 포함된 추론 토큰도 해당 모델의 출력 가격으로 추정되며, 캐시 쓰기·처리 티어·장문 할증 및 미래 가격 변동은 여기서 계산하지 않으므로 추정치다. 호출별 모델명, 요청 ID, 계정 ID, 그룹 ID, 입력·출력·캐시 토큰을 기존 장부에 유지한다.

## 검증
`npm run test:hybrid-models`:
- 실제 공개 모델 ID와 세 가지 역할 매핑
- 추론모델 호환 인자와 호환되지 않는 `temperature`·`max_tokens` 제거
- 가격 계산, 캐시 계산, 날짜 버전 접미사 처리
- Sol 판단 → Luna 발언 → Luna 보정의 연결
- 기존 발언자 검증, 중복 차단, 9+8 HTML 기반 누적 엔진 유지

추가 실운영 검증 필요: 실제 고객 API 키에 해당 모델 접근 권한이 있는지, 사용 한도, Telegram 실발송, API 응답 시간·토큰 및 대화 품질. 배포 성공은 특정 고객 키의 모델 사용 가능성을 보증하지 않는다.
