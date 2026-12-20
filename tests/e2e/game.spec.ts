import { expect, test, type Page } from '@playwright/test';

const goldValue = async (page: Page) => Number(await page.getByTestId('gold').getAttribute('data-value'));
const expectGold = (page: Page, v: number) => expect(page.getByTestId('gold')).toHaveAttribute('data-value', String(v));

/** 派遣直後の「出発!」演出を閉じる */
const dispatch = async (page: Page) => {
  await page.getByTestId('dispatch').click();
  const dep = page.getByTestId('departure');
  await expect(dep).toBeVisible();
  await dep.click();
  await expect(dep).toHaveCount(0);
};

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expectGold(page, 1000);
});

test('一通りのゲームサイクル: 派遣→完了→報酬受領', async ({ page }) => {
  await page.getByTestId('nav-quests').click();
  const quests = page.getByTestId('quest');
  await expect(quests.first()).toBeVisible();
  const before = await quests.count();
  await quests.first().click();
  await expect(page.getByTestId('success-rate')).toBeVisible();
  await dispatch(page);
  await expect(page.getByTestId('quest')).toHaveCount(before - 1);

  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('running')).toHaveCount(1);
  // ギルドホールと遠征アニメーションのキャンバスが描画されている
  await expect(page.getByTestId('guild-hall').locator('canvas')).toBeVisible();
  await expect(page.getByTestId('running').locator('canvas')).toBeVisible();

  // 5分経過させる (依頼は最長5分)
  await page.clock.fastForward('05:01');
  await expect(page.getByTestId('claim')).toHaveCount(1);
  const gold = await goldValue(page);
  await page.getByTestId('claim').click();
  await expect(page.getByTestId('report')).toBeVisible();
  // 演出はタップで段階的に進む
  await expect(page.getByTestId('report')).toContainText(/成功|失敗/);
  await page.getByTestId('report-ok').click();
  await expect(page.getByTestId('report')).toHaveCount(0);
  await expect(page.getByTestId('claim')).toHaveCount(0);
  expect(await goldValue(page)).toBeGreaterThan(gold);
});

test('パーティー派遣と重複派遣の防止', async ({ page }) => {
  await page.getByTestId('nav-quests').click();
  await page.getByTestId('quest').first().click();
  // おまかせ選択を解除して2人を選ぶ
  const members = page.getByTestId('member');
  for (let i = 0; i < 3; i++) {
    if (await members.nth(i).evaluate((el) => el.classList.contains('on'))) await members.nth(i).click();
  }
  await members.nth(0).click();
  await members.nth(1).click();
  await expect(page.getByTestId('dispatch')).toContainText('2人で出発');
  await dispatch(page);

  // 次の依頼では遠征中の2人は選択できない
  await page.getByTestId('quest').first().click();
  await expect(page.getByTestId('member').filter({ hasText: '遠征中' })).toHaveCount(2);
  for (const el of await page.getByTestId('member').filter({ hasText: '遠征中' }).all()) {
    await expect(el).toBeDisabled();
  }
});

test('アプリを閉じている間も時間が進み、再起動時に結果が処理される', async ({ page }) => {
  await page.getByTestId('nav-quests').click();
  await page.getByTestId('quest').first().click();
  await dispatch(page);
  await page.waitForTimeout(200);
  // セーブが書かれていることを確認
  const saved = await page.evaluate(() => localStorage.getItem('guild-forge/save/v1'));
  expect(saved).toContain('"status":"running"');

  // 時計を1時間進めてから再読み込み (オフライン経過の再現)
  await page.clock.setSystemTime(Date.now() + 3_600_000);
  await page.reload();
  await expect(page.getByText('おかえりなさい、ギルドマスター')).toBeVisible();
  await page.getByText('報告を確認する').click();
  await expect(page.getByTestId('claim')).toHaveCount(1);

  // 一括受領は1回だけ有効
  await page.getByTestId('claim-all').click();
  await page.getByTestId('report-ok').click();
  const gold = await goldValue(page);
  await page.reload();
  await expect(page.getByTestId('claim')).toHaveCount(0);
  expect(await goldValue(page)).toBe(gold);
});

test('酒場で雇用すると資金が減る / 資金不足では雇えない', async ({ page }) => {
  await page.getByTestId('nav-adventurers').click();
  await expect(page.getByTestId('adventurer')).toHaveCount(3);
  await page.getByTestId('tab-tavern').click();
  const hireBtns = page.getByTestId('hire');
  const enabled = hireBtns.filter({ hasNot: page.locator(':disabled') });
  const n = await hireBtns.count();
  let hired = false;
  for (let i = 0; i < n; i++) {
    const btn = hireBtns.nth(i);
    if (await btn.isEnabled()) {
      const cost = Number((await btn.innerText()).replace(/[^\d]/g, ''));
      await btn.click();
      await expectGold(page, 1000 - cost);
      hired = true;
      break;
    }
  }
  expect(hired || (await enabled.count()) === 0).toBe(true);
  // 資金が足りない候補のボタンは押せない
  const g = await goldValue(page);
  for (const btn of await page.getByTestId('hire').all()) {
    const cost = Number((await btn.innerText()).replace(/[^\d]/g, ''));
    if (cost > g) await expect(btn).toBeDisabled();
  }
});

test('施設強化でゴールドを消費してレベルが上がる', async ({ page }) => {
  await page.getByTestId('nav-facilities').click();
  const card = page.getByTestId('facility-barracks');
  await expect(card).toContainText('Lv.1');
  await page.getByTestId('upgrade-barracks').click();
  await expect(card).toContainText('Lv.2');
  await expectGold(page, 750);
  // ギルドランクFでは Lv.2 が上限
  await expect(page.getByTestId('upgrade-barracks')).toBeDisabled();
});

test('装備の変更と売却', async ({ page }) => {
  // 冒険者Aの武器を外して売却する
  await page.getByTestId('nav-adventurers').click();
  await page.getByTestId('adventurer').first().click();
  await page.getByTestId('slot-weapon').click();
  await page.getByRole('button', { name: '外す' }).click();
  await expect(page.getByTestId('slot-weapon')).toContainText('未装備');
  await page.keyboard.press('Escape');

  await page.getByTestId('nav-warehouse').click();
  await expect(page.getByTestId('item')).toHaveCount(3);
  const freeItem = page.getByTestId('item').filter({ hasNotText: '装備中' }).first();
  await freeItem.click();
  const gold = await goldValue(page);
  await page.getByTestId('sell').click();
  await expect(page.getByTestId('item')).toHaveCount(2);
  expect(await goldValue(page)).toBeGreaterThan(gold);

  // 装備中のアイテムは売却できない
  await page.getByTestId('item').first().click();
  await expect(page.getByTestId('sell')).toBeDisabled();
});

test('設定画面: バージョン表記と初期化', async ({ page }) => {
  await page.getByTestId('nav-facilities').click();
  await page.getByTestId('upgrade-barracks').click();
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('version')).toHaveText('Ver.0.2.0');
  await page.getByTestId('reset').click();
  await page.getByTestId('reset-confirm').click();
  await expectGold(page, 1000);
});

test('スマートフォン表示: 横スクロールが発生しない', async ({ page }) => {
  for (const tab of ['home', 'adventurers', 'quests', 'warehouse', 'facilities', 'settings']) {
    await page.getByTestId(`nav-${tab}`).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, tab).toBeLessThanOrEqual(0);
  }
  // タブバーが画面下部に固定表示されている
  const box = await page.locator('.tabbar').boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.y + box!.height).toBeGreaterThanOrEqual(vp.height - 1);
});

test('PWA: マニフェストとService Workerが提供される', async ({ page }) => {
  // ブラウザ内から取得する（実際の利用者と同じ経路）
  const res = await page.evaluate(async () => {
    const m = await fetch('./manifest.webmanifest');
    const sw = await fetch('./sw.js');
    return { ok: m.ok, json: await m.json(), sw: sw.ok };
  });
  expect(res.ok).toBe(true);
  expect(res.json.name).toBe('GUILD FORGE');
  expect(res.json.lang).toBe('ja');
  expect(res.sw).toBe(true);
  expect(await page.locator('link[rel="manifest"]').count()).toBe(1);
});

test('オフライン動作: Service Worker 登録後はネットワークなしで起動できる', async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // SW が制御下に入るまで一度再読み込み
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('gold')).toBeVisible();
  await expect(page.locator('.brand-name')).toHaveText('GUILD FORGE');
  await context.setOffline(false);
});
