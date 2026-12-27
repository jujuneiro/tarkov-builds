import { chromium, assert, readFile } from './browser-fixture.mjs';
import { published, origin } from './published-fixture.mjs';

const browser=await chromium.launch({channel:process.env.TEST_BROWSER??'msedge',headless:true});
const {page:p,errors,requests}=await published(browser,{viewport:{width:1440,height:900}});
const click=name=>p.getByRole('button',{name,exact:true}).first().click();
const selected=p.locator('.installed-list li');
const shot=async name=>{
  if(process.env.TL_SHOTS)await p.screenshot({path:'.tactical-tools.local/'+process.env.TL_SHOTS+'-'+name+'.png'});
};
async function responsive(name){
  for (const [width,height] of [[360,800],[768,1024],[1920,1080]]) {
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' '+width);
  }
  await p.setViewportSize({width:1440,height:900});
}
async function check(){
  const response=await p.goto(origin,{waitUntil:'domcontentloaded'});
  assert.equal(response.status(),200);
  const version=JSON.parse(await readFile('package.json','utf8')).version;
  await p.locator('.weapon-row').first().waitFor();
  assert.equal(await p.locator('.version-label').textContent(),'v'+version);
  assert.equal(await p.locator('.weapon-row').count(),172);
  await p.click('.tl-login-button');
  const fields=p.locator('.tl-auth-modal input');
  assert.equal(await fields.count(),2);
  await click('Создать аккаунт');
  assert.equal(await fields.count(),3);
  await click('Вернуться ко входу');
  await click('Забыли пароль?');
  assert.equal(await fields.count(),1);
  await p.getByLabel('Закрыть',{exact:true}).click();
  console.log('Pages',version,'account forms OK, no submission');
  await p.getByPlaceholder('Поиск оружия…').fill('STM-9');
  await p.locator('.weapon-row').first().click();
  await p.locator('.mod-picker-trigger').first().click();
  await p.locator('.mod-options-list .mod-option').first().click();
  await p.locator('.mod-picker-trigger.has-mod').first().click();
  await p.locator('.mod-option-remove').click();
  assert.equal(await selected.count(),0);
  await click('Выбранное');
  await p.locator('.generator-sbeu').click();
  await selected.first().waitFor();
  await p.locator('.build-actions button').click();
  for(const weapon of ['ПП-19-01','Сайга-9','РПДН','STM-9']){
    await p.getByPlaceholder('Поиск оружия…').fill(weapon);
    await p.locator('.weapon-row').first().click();
    await p.locator('.generator-meta').click();
    await selected.first().waitFor();
    assert.ok((await p.locator('.build-hint').textContent()).includes('Совместимость проверена'));
    console.log(weapon,await selected.count(),'modules');
  }
  await responsive('builder');
  await click('Сохранить сборку');
  const name=p.getByLabel('Название сборки');
  await name.fill('Гостевая проверка');
  await click('Записать');
  await click('Переименовать');await name.fill('Гостевая STM');await click('Записать');
  await click('В избранное');
  await p.reload({waitUntil:'domcontentloaded'});
  await p.locator('.shelf-toggle').click();
  await p.getByRole('button',{name:/Избранное · 1/}).click();
  await click('Гостевая STM');
  await selected.first().waitFor();
  const installed=await selected.allTextContents();
  await click('Поделиться');
  const url=await p.locator('#share-url').inputValue();
  assert.ok(url.startsWith(origin+'#build='));
  const second=await published(browser,{viewport:{width:360,height:800},hasTouch:true});
  await second.page.goto(url,{waitUntil:'domcontentloaded'});
  await second.page.locator('.installed-list li').first().waitFor();
  assert.deepEqual(await second.page.locator('.installed-list li').allTextContents(),installed);
  assert.deepEqual(second.errors,[]);
  await second.page.close();
  console.log('Manual editing, SBEU, META, guest favorites and shared build OK');
  await click('ПРОФИЛЬ');
  const level=p.locator('.profile-field input').first();
  const mode=p.locator('.profile-mode-switch button');
  await p.locator('.profile-save:enabled').waitFor();
  assert.equal(await level.inputValue(),'');
  for(const [i,value] of [[0,'54'],[1,'49']]){
    await mode.nth(i).click();
    await p.locator('.profile-save:enabled').waitFor();
    assert.equal(await level.inputValue(),'');
    await level.fill(value);
    await p.getByRole('checkbox').check();
    for(const row of await p.locator('.profile-trader').all()){
      const sel=row.locator('select');
      const n=await sel.locator('option').count();
      await sel.selectOption({index:n-1});
      await row.locator('input').fill('2');
    }
    await p.locator('.profile-save').click();
    await p.getByText(/профиль сохранён/).waitFor();
  }
  await mode.first().click();
  await p.waitForFunction(()=>document.querySelector('.profile-field input').value==='54');
  await responsive('profile');await shot('profile');
  await click('КОНСТРУКТОР');
  await click('По бюджету');
  await p.locator('.meta-budget-field input').fill('200000');
  const run=()=>p.locator('.generator-meta').click();
  await p.waitForFunction(()=>document.querySelector('.economy-heading')?.textContent.includes('TARKOV.DEV'));
  await run();
  await p.locator('.generator-notice').filter({hasText:'Обвес:'}).waitFor();
  await click('По профилю');
  await p.locator('.meta-budget-field input').fill('600000');
  const price=s=>Number(s.replace(/\D/g,''));
  for(const mode of ['PVP','PVE']){
    await p.locator('.purchase-mode').getByText(mode,{exact:true}).click();
    await p.waitForFunction(()=>document.querySelector('.economy-heading')?.textContent.includes('TARKOV.DEV'));
    await run();
    await p.locator('.generator-notice').filter({hasText:'Комплект '+mode}).waitFor({timeout:5000});
    const total=price(await p.locator('.shopping-total b').textContent());
    const items=await p.locator('.shopping li strong').allTextContents();
    assert.ok(total>0&&total<=600000&&items.length>1);
    assert.equal(total,items.reduce((s,v)=>s+price(v),0));
    console.log(mode,'shopping rows',items.length,'budget and total OK');
  }
  await p.locator('.purchase-mode').getByText('PVP',{exact:true}).click();
  await click('КВЕСТЫ');
  await p.locator('.planner summary').waitFor();
  assert.equal(await p.locator('.quests-sync-warning,.quest-edit-button,.quest-admin-add').count(),0);
  const query=p.getByPlaceholder('Поиск задания...');
  await query.fill('zzzz-empty-quest');
  await p.locator('.quests-empty').first().waitFor();
  await query.fill('');
  const rows=p.locator('.quest-row');
  await rows.first().click();
  const taskCount=await rows.count();
  await p.locator('.quest-complete-button').click();
  await p.locator('.quests-filters select').last().selectOption('done');
  assert.equal(await rows.count(),1);
  await p.locator('.quests-filters select').last().selectOption('all');
  await p.locator('.planner summary').click();
  await p.locator('.planner-tabs button').nth(1).click();
  await p.locator('.plan-quest').first().waitFor();
  await p.locator('.planner section > label input').check();
  await p.locator('.plan-item input').first().check();
  await responsive('quests');await shot('planner');
  await click('PVE');await p.locator('.planner summary').waitFor();
  await rows.first().waitFor();
  console.log('quests',taskCount,'PvP',await rows.count(),'PvE');
  await p.locator('.quests-filters select').last().selectOption('done');
  assert.equal(await rows.count(),0);
  await click('PVP');await p.locator('.planner summary').waitFor();
  await p.locator('.planner summary').click();
  await p.locator('.planner section > label input').check();
  await p.locator('.plan-item input:checked').first().waitFor();
  await p.locator('.plan-quest').first().click();
  await p.locator('.quest-detail-panel').waitFor();
  await click('КАРТЫ');
  await p.locator('.atlas-pin').first().waitFor();
  await responsive('maps');
  assert.deepEqual(errors,[]);
  for(const key of ['/regular/items','/regular/traders','/pve/items','/pve/traders','Supabase/quests'])
    assert.ok(requests.some(([path,status])=>path===key&&status===200),key);
  console.log('Profile, guest progress, quest planner, supplies, navigation and 360/768/1920 OK');
}
try {await check()}
catch(e){
  console.log('State',await p.locator('.price-note,.generator-notice,.quests-sync-warning,.atlas-state').allTextContents(),
    'HTTP',requests,errors);
  throw e;
}finally{await browser.close()}
