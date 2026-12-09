import { test, expect } from "@playwright/test";
for (const [w,h] of [[390,844],[1440,900]]) {
 for (const via of ["dialog","page"]) test(`picker ${via} ${w}`, async ({ page }) => {
  await page.setViewportSize({width:w,height:h});
  if (via==="dialog") {
    await page.goto("http://localhost:3001/en/shop"); 
    await page.getByRole("button",{name:/account|sign in|log in/i}).first().click();
    await page.getByRole("button",{name:/create account/i}).first().click();
  } else await page.goto("http://localhost:3001/en/account/login");
  await page.waitForTimeout(800);
  await page.screenshot({path:`/private/tmp/claude-501/-Users-patrickoliveira-orca-workspaces-Oboya-Website-main/a5aedd21-8445-4e63-9344-b4d01fa6daa6/scratchpad/pre-${via}-${w}.png`});
  const trig = page.locator('button[aria-haspopup="listbox"]').first();
  await trig.scrollIntoViewIfNeeded().catch(()=>{});
  const found = await trig.count();
  console.log("trigger count", found);
  await trig.click();
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  const tb = await trig.boundingBox(); const lb = await list.boundingBox(); const vp = page.viewportSize()!;
  console.log(via,w,JSON.stringify({tb,lb}));
  expect(lb!.y+lb!.height).toBeLessThanOrEqual(vp.height); expect(lb!.y).toBeGreaterThanOrEqual(0);
  expect(Math.abs(lb!.x-tb!.x)).toBeLessThan(w<500?200:5);
  expect(await list.evaluate(e=>e.scrollHeight>e.clientHeight)).toBe(true);
  await page.screenshot({path:`/private/tmp/claude-501/-Users-patrickoliveira-orca-workspaces-Oboya-Website-main/a5aedd21-8445-4e63-9344-b4d01fa6daa6/scratchpad/open-${via}-${w}.png`});
  await page.keyboard.type("braz");
  await expect(page.getByRole("option").first()).toContainText(/brazil/i);
  await page.keyboard.press("Enter");
  await expect(list).toBeHidden();
  await expect(trig).toBeFocused();
  await expect(trig).toContainText(/brazil/i);
  await page.screenshot({path:`/private/tmp/claude-501/-Users-patrickoliveira-orca-workspaces-Oboya-Website-main/a5aedd21-8445-4e63-9344-b4d01fa6daa6/scratchpad/done-${via}-${w}.png`});
 });
}
