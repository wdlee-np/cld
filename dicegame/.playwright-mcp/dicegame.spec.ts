/**
 * 주사위 게임 통합 테스트 (Playwright)
 * Task 9: 전체 플로우 + 엣지 케이스
 */

import { test, expect, Page } from '@playwright/test';

const BASE_URL = 'http://localhost:3000';

// ─────────────────────────────────────────────
// 헬퍼 함수
// ─────────────────────────────────────────────

/** 서버 주사위 결과를 특정 값으로 조작하기 위해 여러 번 시도 */
async function rollUntilWin(page: Page, number: number, maxTries = 20): Promise<boolean> {
  for (let i = 0; i < maxTries; i++) {
    // 숫자 선택
    await page.click(`.number-btn[data-number="${number}"]`);
    // 던지기
    await page.click('#roll-btn');
    // 애니메이션 대기 (2초)
    await page.waitForTimeout(2200);

    const winVisible = await page.locator('#win-result').isVisible();
    if (winVisible) return true;

    // 실패 시 다시 던지기
    await page.click('#retry-btn');
    await page.waitForTimeout(300);
  }
  return false;
}

// ─────────────────────────────────────────────
// 1. 메인 페이지 렌더링
// ─────────────────────────────────────────────
test.describe('메인 페이지 렌더링', () => {
  test('페이지 제목과 핵심 요소가 표시된다', async ({ page }) => {
    await page.goto(BASE_URL);

    // 제목
    await expect(page.locator('h1')).toContainText('주사위 이벤트');

    // 숫자 버튼 6개
    const numberBtns = page.locator('.number-btn');
    await expect(numberBtns).toHaveCount(6);

    // 던지기 버튼 (비활성)
    const rollBtn = page.locator('#roll-btn');
    await expect(rollBtn).toBeDisabled();

    // 연속 횟수 0
    await expect(page.locator('#streak-count')).toHaveText('0');
  });

  test('숫자 선택 전 던지기 버튼이 비활성화된다', async ({ page }) => {
    await page.goto(BASE_URL);
    await expect(page.locator('#roll-btn')).toBeDisabled();
  });

  test('숫자를 선택하면 던지기 버튼이 활성화된다', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.click('.number-btn[data-number="3"]');
    await expect(page.locator('#roll-btn')).toBeEnabled();
    await expect(page.locator('.number-btn[data-number="3"]')).toHaveClass(/active/);
  });

  test('한 번에 하나의 숫자만 선택된다', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.click('.number-btn[data-number="2"]');
    await page.click('.number-btn[data-number="5"]');

    // 2번은 active 아님, 5번은 active
    await expect(page.locator('.number-btn[data-number="2"]')).not.toHaveClass(/active/);
    await expect(page.locator('.number-btn[data-number="5"]')).toHaveClass(/active/);
  });
});

// ─────────────────────────────────────────────
// 2. 주사위 던지기 플로우
// ─────────────────────────────────────────────
test.describe('주사위 던지기 플로우', () => {
  test('던지기 클릭 시 버튼이 비활성화되고 애니메이션이 시작된다', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.click('.number-btn[data-number="1"]');
    await page.click('#roll-btn');

    // 던지기 중 버튼 비활성화
    await expect(page.locator('#roll-btn')).toBeDisabled();
    // 굴리는 중 텍스트
    await expect(page.locator('#dice-label')).toContainText('주사위 굴리는 중');
  });

  test('결과가 나온 후 결과 영역이 표시된다', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.click('.number-btn[data-number="1"]');
    await page.click('#roll-btn');

    // 애니메이션 대기
    await page.waitForTimeout(2500);

    // 결과 영역 표시 확인
    await expect(page.locator('#result-area')).toHaveClass(/visible/);

    // 다시 던지기 버튼 표시
    await expect(page.locator('#retry-btn')).toHaveClass(/visible/);
  });

  test('다시 던지기 클릭 시 UI가 초기화된다', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.click('.number-btn[data-number="3"]');
    await page.click('#roll-btn');
    await page.waitForTimeout(2500);

    await page.click('#retry-btn');
    await page.waitForTimeout(300);

    // 버튼 비활성화
    await expect(page.locator('#roll-btn')).toBeDisabled();
    // 결과 영역 숨김
    await expect(page.locator('#result-area')).not.toHaveClass(/visible/);
    // 선택 초기화
    const activeBtn = page.locator('.number-btn.active');
    await expect(activeBtn).toHaveCount(0);
  });
});

// ─────────────────────────────────────────────
// 3. 연속 당첨 시스템
// ─────────────────────────────────────────────
test.describe('연속 당첨 시스템 (API 레벨)', () => {
  test('POST /api/roll: 적중 시 win:true, streak 증가', async ({ request }) => {
    // 선택 = 결과가 될 때까지 시도
    let winData = null;
    for (let i = 0; i < 30; i++) {
      const num = (i % 6) + 1;
      const res = await request.post(`${BASE_URL}/api/roll`, {
        data: { selected: num },
      });
      const data = await res.json();
      if (data.win) {
        winData = data;
        break;
      }
    }
    expect(winData).not.toBeNull();
    expect(winData.win).toBe(true);
    expect(winData.streak).toBeGreaterThan(0);
  });

  test('POST /api/roll: 실패 시 streak가 0으로 초기화', async ({ request }) => {
    // streak를 먼저 쌓아두기 어려우므로 실패 케이스만 확인
    // 실패 응답에서 streak=0 확인
    let loseData = null;
    for (let i = 0; i < 30; i++) {
      const num = (i % 6) + 1;
      const res = await request.post(`${BASE_URL}/api/roll`, {
        data: { selected: num },
      });
      const data = await res.json();
      if (!data.win && !data.outOfStock) {
        loseData = data;
        break;
      }
    }
    if (loseData) {
      expect(loseData.win).toBe(false);
      expect(loseData.streak).toBe(0);
    }
  });

  test('POST /api/roll: 잘못된 숫자 입력 시 400 반환', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/roll`, {
      data: { selected: 7 },
    });
    expect(res.status()).toBe(400);
  });

  test('POST /api/roll: 숫자 미입력 시 400 반환', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/roll`, {
      data: {},
    });
    expect(res.status()).toBe(400);
  });
});

// ─────────────────────────────────────────────
// 4. 개인정보 입력 폼 검증
// ─────────────────────────────────────────────
test.describe('당첨자 정보 입력 폼', () => {
  test('이름 미입력 시 에러 메시지 표시', async ({ page }) => {
    await page.goto(BASE_URL);

    // 폼을 강제로 노출 (JS 조작)
    await page.evaluate(() => {
      document.getElementById('claim-form')!.classList.add('visible');
      (document.getElementById('claim-grade') as HTMLInputElement).value = '3';
      (document.getElementById('claim-prize') as HTMLInputElement).value = '스타벅스';
    });

    await page.fill('#input-phone', '010-1234-5678');
    await page.click('#submit-btn');

    await expect(page.locator('#error-name')).toHaveClass(/visible/);
  });

  test('잘못된 연락처 형식 입력 시 에러 메시지 표시', async ({ page }) => {
    await page.goto(BASE_URL);

    await page.evaluate(() => {
      document.getElementById('claim-form')!.classList.add('visible');
      (document.getElementById('claim-grade') as HTMLInputElement).value = '3';
      (document.getElementById('claim-prize') as HTMLInputElement).value = '스타벅스';
    });

    await page.fill('#input-name', '홍길동');
    await page.fill('#input-phone', '12345');  // 잘못된 형식
    await page.click('#submit-btn');

    await expect(page.locator('#error-phone')).toHaveClass(/visible/);
  });

  test('올바른 입력 시 에러 없이 제출 진행', async ({ page }) => {
    await page.goto(BASE_URL);

    await page.evaluate(() => {
      document.getElementById('claim-form')!.classList.add('visible');
      (document.getElementById('claim-grade') as HTMLInputElement).value = '3';
      (document.getElementById('claim-prize') as HTMLInputElement).value = '스타벅스 기프티콘';
    });

    await page.fill('#input-name', '테스트유저');
    await page.fill('#input-phone', '010-9999-8888');
    await page.click('#submit-btn');

    // 에러 없음
    await expect(page.locator('#error-name')).not.toHaveClass(/visible/);
    await expect(page.locator('#error-phone')).not.toHaveClass(/visible/);

    // 완료 메시지 대기
    await page.waitForSelector('#claim-complete.visible', { timeout: 5000 });
    await expect(page.locator('#claim-complete')).toHaveClass(/visible/);
  });
});

// ─────────────────────────────────────────────
// 5. 당첨 저장 API 검증
// ─────────────────────────────────────────────
test.describe('POST /api/claim 검증', () => {
  test('이름 2자 미만 시 400 반환', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/claim`, {
      data: { name: '홍', phone: '010-1234-5678', grade: '3', prizeName: '스타벅스' },
    });
    expect(res.status()).toBe(400);
  });

  test('잘못된 전화번호 형식 시 400 반환', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/claim`, {
      data: { name: '홍길동', phone: '01012345678', grade: '3', prizeName: '스타벅스' },
    });
    expect(res.status()).toBe(400);
  });

  test('잘못된 등급 시 400 반환', async ({ request }) => {
    const res = await request.post(`${BASE_URL}/api/claim`, {
      data: { name: '홍길동', phone: '010-1234-5678', grade: '9', prizeName: '없음' },
    });
    expect(res.status()).toBe(400);
  });
});

// ─────────────────────────────────────────────
// 6. 어드민 페이지
// ─────────────────────────────────────────────
test.describe('어드민 페이지', () => {
  test('어드민 페이지 접속 시 로그인 폼이 표시된다', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin`);
    await expect(page.locator('#login-section')).toBeVisible();
    await expect(page.locator('#dashboard-section')).not.toBeVisible();
  });

  test('잘못된 비밀번호 입력 시 에러 메시지 표시', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin`);
    await page.fill('#admin-id', 'admin');
    await page.fill('#admin-pw', 'wrongpassword');
    await page.click('#login-btn');

    await expect(page.locator('#login-error')).toHaveClass(/visible/);
  });

  test('올바른 자격증명으로 로그인 성공 후 대시보드 표시', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin`);
    await page.fill('#admin-id', 'admin');
    await page.fill('#admin-pw', 'pass123');
    await page.click('#login-btn');

    await page.waitForSelector('#dashboard-section', { timeout: 3000 });
    await expect(page.locator('#dashboard-section')).toBeVisible();
    await expect(page.locator('#login-section')).not.toBeVisible();
  });

  test('경품 목록이 3개 표시된다', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin`);
    await page.fill('#admin-id', 'admin');
    await page.fill('#admin-pw', 'pass123');
    await page.click('#login-btn');
    await page.waitForSelector('#prize-tbody tr');

    const rows = page.locator('#prize-tbody tr');
    await expect(rows).toHaveCount(3);
  });

  test('경품 이름 수정 후 저장 성공', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin`);
    await page.fill('#admin-id', 'admin');
    await page.fill('#admin-pw', 'pass123');
    await page.click('#login-btn');
    await page.waitForSelector('#prize-tbody tr');

    // 3등 경품명 수정
    const nameInput = page.locator('input[data-grade="3"][data-field="name"]');
    await nameInput.fill('수정된 경품');
    await page.click('#save-prizes-btn');

    await expect(page.locator('#prize-success')).toHaveClass(/visible/, { timeout: 3000 });
  });

  test('로그아웃 후 로그인 화면으로 이동', async ({ page }) => {
    await page.goto(`${BASE_URL}/admin`);
    await page.fill('#admin-id', 'admin');
    await page.fill('#admin-pw', 'pass123');
    await page.click('#login-btn');
    await page.waitForSelector('#dashboard-section');

    await page.click('#logout-btn');
    await expect(page.locator('#login-section')).toBeVisible();
  });
});

// ─────────────────────────────────────────────
// 7. 어드민 API 인증 보호
// ─────────────────────────────────────────────
test.describe('어드민 API 인증 보호', () => {
  test('인증 없이 GET /api/admin/prizes 접근 시 401', async ({ request }) => {
    // 새 컨텍스트(세션 없음)로 요청
    const res = await request.get(`${BASE_URL}/api/admin/prizes`);
    expect(res.status()).toBe(401);
  });

  test('인증 없이 GET /api/admin/winners 접근 시 401', async ({ request }) => {
    const res = await request.get(`${BASE_URL}/api/admin/winners`);
    expect(res.status()).toBe(401);
  });

  test('인증 없이 PUT /api/admin/prizes 접근 시 401', async ({ request }) => {
    const res = await request.put(`${BASE_URL}/api/admin/prizes`, {
      data: { prizes: [] },
    });
    expect(res.status()).toBe(401);
  });
});

// ─────────────────────────────────────────────
// 8. 당첨자 조회 (어드민)
// ─────────────────────────────────────────────
test.describe('당첨자 조회', () => {
  test('GET /api/admin/winners: 로그인 후 당첨자 목록 반환', async ({ page, request }) => {
    // 로그인하여 세션 생성
    await page.goto(`${BASE_URL}/admin`);
    await page.fill('#admin-id', 'admin');
    await page.fill('#admin-pw', 'pass123');
    await page.click('#login-btn');
    await page.waitForSelector('#dashboard-section');

    // 같은 브라우저 컨텍스트 내에서 API 요청
    const res = await page.request.get(`${BASE_URL}/api/admin/winners`);
    expect(res.status()).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.winners)).toBe(true);
  });

  test('당첨자 테이블에 데이터가 있으면 행이 표시된다', async ({ page }) => {
    // 먼저 당첨자 데이터 1건 생성
    await page.request.post(`${BASE_URL}/api/claim`, {
      data: {
        name: '테스트',
        phone: '010-0000-0001',
        grade: '3',
        prizeName: '스타벅스 기프티콘',
      },
    });

    await page.goto(`${BASE_URL}/admin`);
    await page.fill('#admin-id', 'admin');
    await page.fill('#admin-pw', 'pass123');
    await page.click('#login-btn');
    await page.waitForSelector('#dashboard-section');

    // winners-empty 숨김, 테이블 행 존재
    await expect(page.locator('#winners-empty')).not.toBeVisible();
    const rows = page.locator('#winners-tbody tr');
    expect(await rows.count()).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────
// 9. 반응형 레이아웃
// ─────────────────────────────────────────────
test.describe('반응형 레이아웃', () => {
  test('모바일(375px) 화면에서 숫자 버튼 6개가 모두 표시된다', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(BASE_URL);

    const btns = page.locator('.number-btn');
    await expect(btns).toHaveCount(6);

    // 모든 버튼이 화면 내에 있는지 확인
    for (let i = 0; i < 6; i++) {
      await expect(btns.nth(i)).toBeInViewport();
    }
  });

  test('모바일에서 어드민 로그인 폼이 정상 표시된다', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${BASE_URL}/admin`);
    await expect(page.locator('#login-section')).toBeVisible();
    await expect(page.locator('#login-btn')).toBeInViewport();
  });
});
