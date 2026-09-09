# 포인트 마켓 운영

`setupShopSchema()`를 Apps Script 편집기에서 수동 실행하면 없는 시트와 설정만 추가합니다. 다시 실행해도 기존 상품, 예산, 주문을 초기화하지 않습니다.

## 현재 테스트 설정

Settings의 4행은 `key | value | description` 헤더입니다.

| key | value | 의미 |
| --- | --- | --- |
| shop_mode | test | off: 비공개, test: 지정 학생, all: 활성 학생 전체 |
| shop_test_student_id | S16 | 테스트 접근 대상 |
| shop_open | Y | N이면 둘러보기만 가능 |
| shop_title | POINT MARKET | 마켓 이름 |

S16에만 1,000P 테스트 예산을 생성합니다. 학생 누적 포인트와 PointLogs에는 영향을 주지 않습니다. 로그인 전 응답에는 테스트 학생 ID가 포함되지 않으며, 마켓 API는 학생 세션과 설정을 매번 확인합니다.

## 새 시트

모든 새 시트는 1행 제목, 2행 설명, 3행 빈 행, 4행 헤더, 5행부터 데이터 구조입니다.

### ShopProducts

`product_id, category, name, description, price_points, stock_qty, max_per_student, badge, image_url, active, visibility, sort_order`

- 상품 ID는 고유하게 입력합니다. 가격과 최초 재고는 0 이상의 정수입니다.
- `max_per_student`가 빈칸 또는 0이면 별도 제한이 없습니다.
- `active=Y` 상품만 표시합니다. `visibility=test`는 테스트 전용, `all`은 실제 운영 상품입니다.
- 이미지는 HTTPS 주소를 사용합니다. 빈칸이면 카테고리 placeholder가 표시됩니다.
- 최초 재고에서 취소되지 않은 주문 수량을 빼서 남은 재고를 계산합니다.

### ShopWallets

`student_id, budget_points, active, memo, updated_at`

쇼핑 전용 예산입니다. `active=Y`여야 구매할 수 있습니다. 예산에서 취소되지 않은 주문 금액을 빼서 잔액을 계산하며 예산 자체를 차감하지 않습니다.

### ShopOrders

`order_item_id, order_id, student_id, product_id, product_name_snapshot, quantity, unit_price_points, total_points, status, created_at, fulfilled_at, memo`

한 결제의 여러 상품은 같은 order_id를 가집니다. `ordered`는 주문 완료, `fulfilled`는 지급 완료, `cancelled`는 취소입니다. 취소된 주문은 잔액과 재고 계산에서 제외됩니다. memo의 checkout 식별자는 통신 재시도에 따른 중복 주문을 막으므로 임의로 수정하지 않습니다.

## 실제 운영 전

1. `shop_open=N`으로 두고 실제 상품의 가격, 재고, 제한을 입력합니다. 실제 상품은 `visibility=all`로 설정합니다.
2. 테스트 주문이 남아 있으면 시트에서 확인 후 `cancelled` 처리합니다.
3. 학년말 포인트 확정 후 필요할 때만 `snapshotShopWalletsFromCurrentPoints()`를 수동 실행합니다. 취소되지 않은 주문이 하나라도 있으면 실행이 거부됩니다.
4. 예산과 상품을 확인하고 `shop_mode=all`, `shop_open=Y`로 변경합니다.

스냅샷은 자동 실행되지 않고 API로도 호출할 수 없습니다. 이번 개발에서는 실행하지 않습니다. 공개 범위 변경은 학생이 최신 홈 데이터를 불러올 때 반영되며 주문 시에는 항상 현재 서버 설정을 다시 확인합니다.
