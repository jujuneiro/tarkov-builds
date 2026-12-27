import { local, origin, chromium, assert, readFile } from './browser-fixture.mjs';
import { randomUUID } from 'node:crypto';

const browser=await chromium.launch({channel:process.env.TEST_BROWSER??'msedge',headless:true});
const problems=[];
const button=(p,name)=>p.getByRole('button',{name,exact:true}).first().click();
const pick=p=>p.locator('.weapon-row').filter({hasText:'STM-9'}).first().click();
const shots=async (p,name)=>{
  if(process.env.TL_SHOTS)await p.screenshot({path:'.tactical-tools.local/'+process.env.TL_SHOTS+'-'+name+'.png'});
};
async function widthCheck(p,stage){
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const bounds=await p.evaluate(()=>{
    const overflow=[...document.querySelectorAll('button:enabled,input,select,h1,.panel,.price-note,.quest-detail-panel')].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.width>0 && (r.left< -1 || r.right>innerWidth+1) && getComputedStyle(el).visibility!=='hidden';
    }).slice(0,4).map(el=>el.className||el.tagName);
    return {w:innerWidth,scroll:document.documentElement.scrollWidth,overflow};
  });
  if(bounds.w<bounds.scroll||bounds.overflow.length)problems.push({stage,...bounds});
  await shots(p,stage+'-'+bounds.w);
}
async function offline(width,height){
  const {page:p,errors}=await local(browser,{viewport:{width,height},hasTouch:width<1000});
  const seen=[];
  p.on('request',r=>seen.push(r.url()));
  await p.goto(origin+'#map=reserve&mode=pvp');
  await p.locator('.atlas-pin').first().waitFor();
  assert.ok(!seen.some(url=>/weapons\.json|mods\.json|presets\.json|json\.tarkov\.dev|market-pvp\.json/.test(url)));
  await button(p,'КОНСТРУКТОР');
  await p.getByText(/Локальные цены PVP/).waitFor();
  await p.getByPlaceholder('Поиск оружия…').fill('zzzz-test-empty');
  await p.locator('.empty-list').waitFor();
  await p.getByPlaceholder('Поиск оружия…').fill('');
  await pick(p);
  await p.locator('.weapon-hero-image img').scrollIntoViewIfNeeded();
  await p.waitForFunction(() => {
    const img=document.querySelector('.weapon-hero-image img');
    return img?.naturalWidth > 0 && img.src.startsWith(location.origin+'/tarkov-builds/images/');
  });
  await p.locator('.generator-meta').click();
  await p.locator('.installed-list li').first().waitFor();
  await button(p,'По профилю');
  await p.locator('.meta-budget-field input').fill('150000');
  await p.locator('.generator-meta').click();
  await p.locator('.generator-notice').filter({hasText:'актуальные цены'}).waitFor();
  assert.equal(await p.locator('.shopping-total').count(),0);
  await p.evaluate(()=>scrollTo(0,0));
  await widthCheck(p,'builder');
  assert.equal(await p.locator('.generator-mode-option').evaluateAll(els=>
    els.filter(b=>b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+1).length),0,'generator labels '+width);
  await button(p,'ПРОФИЛЬ');
  await p.locator('.profile-save:enabled').waitFor();
  await widthCheck(p,'profile');
  await button(p,'КВЕСТЫ');
  await p.locator('.quest-row').first().click();
  const query=p.getByPlaceholder('Поиск задания...');
  await query.fill('zzzzz-no-task');
  await p.getByText('Ничего не найдено',{exact:true}).waitFor();
  assert.equal(await p.locator('.quest-complete-button').count(),0);
  await query.fill('');
  await p.locator('.planner summary').click();
  await p.evaluate(()=>scrollTo(0,0));
  await widthCheck(p,'planner');
  await p.locator('.planner summary').click();
  await widthCheck(p,'quests');
  assert.equal(seen.filter(url=>url.endsWith('/quests-pvp.json')).length,1);
  await button(p,'КОНСТРУКТОР');
  await p.locator('.purchase-mode').getByText('PVE').click();
  await p.getByText(/Локальные цены PVE/).waitFor();
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('Offline, direct map, lazy data, empty lists and screens',width);
}
async function failures(){
  const {page:p,errors}=await local(browser);
  let release;
  const slow=new Promise(resolve=>{release=resolve});
  await p.route('**/data/weapons.json',async r=>{await slow;await r.fulfill({json:[]})},{times:1});
  await p.route('**/data/market-pvp.json',r=>r.fulfill({status:503}),{times:1});
  await p.goto(origin);
  await p.getByText('Загружаем арсенал').waitFor();
  release();
  await p.getByText(/Не удалось загрузить арсенал/).waitFor();
  await p.route('**/data/presets.json',r=>r.fulfill({status:404}),{times:1});
  await button(p,'Повторить загрузку');
  await p.getByText(/Изображения пресетов недоступны/).waitFor();
  await pick(p);
  await p.locator('.generator-meta').click();
  await p.locator('.installed-list li').first().waitFor();
  await p.getByText(/Нет данных о ценах/).waitFor();
  await button(p,'Обновить цены');
  await p.getByText(/Локальные цены PVP/).waitFor();
  await p.route('**/data/quests-pvp.json',r=>r.fulfill({status:404}),{times:1});
  await button(p,'КВЕСТЫ');
  await p.locator('.quests-error').waitFor();
  await button(p,'Повторить');
  await p.locator('.quest-row').first().waitFor();
  await p.route('**/atlas/pvp-reserve.json*',r=>r.fulfill({status:404}),{times:1});
  await button(p,'КАРТЫ');
  await p.getByText(/Не удалось загрузить локальную карту/).waitFor();
  await button(p,'Повторить');
  await p.locator('.atlas-stage').waitFor();
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('Simulated load failures and successful retries OK');
}

// Everything including signup, login, logout and PostgREST is isolated on reserved .invalid origins.
async function account(){
  const {page:p,errors}=await local(browser,{viewport:{width:360,height:800}},true);
  await p.routeWebSocket('**/*',()=>{});
  const email='example@example.invalid';
  const user={id:randomUUID(),email,role:'authenticated',aud:'authenticated',user_metadata:{username:'Tester'}};
  const calls=[],progress=new Map();
  let settings;
  const prices=JSON.parse(await readFile('public/data/market-pvp.json','utf8'));
  await p.route('https://json.tarkov.dev/**',r=>r.fulfill({
    json:{data:r.request().url().endsWith('/items')?{items:prices.items}:prices.traders},
  }));
  await p.route('https://test.invalid/**',async r=>{
    const req=r.request(),path=new URL(req.url()).pathname,method=req.method();
    const ok=json=>r.fulfill({json});
    const done=()=>r.fulfill({status:204});
    calls.push(method+' '+path);
    if(method==='OPTIONS')return done();
    if(path==='/auth/v1/signup')return ok(user);
    if(path==='/auth/v1/recover'||path==='/auth/v1/resend')return ok({});
    if(path==='/auth/v1/token')return ok({user,access_token:randomUUID(),refresh_token:randomUUID(),token_type:'bearer',expires_in:3600});
    if(path==='/auth/v1/user')return ok(user);
    if(path==='/auth/v1/logout')return done();
    if(['/rest/v1/user_roles','/rest/v1/quests'].includes(path))return ok([]);
    if(path==='/rest/v1/user_settings'){
      if(method==='GET')return ok(settings?[settings]:[]);
      if(method==='POST'){settings=req.postDataJSON();return done()}
    }
    if(path==='/rest/v1/quest_progress'){
      if(method==='GET')return ok([...progress.values()]);
      if(method==='POST'){const row=req.postDataJSON();progress.set(row.quest_id,row);return done()}
    }
    problems.push({method,path});
    return r.fulfill({status:404});
  });
  await p.goto(origin);
  await p.click('.tl-login-button');
  await button(p,'Создать аккаунт');
  await p.locator('input[type=email]').fill(email);
  await p.locator('input[type=password]').fill(randomUUID());
  await widthCheck(p,'signup');
  await p.click('.tl-auth-submit');
  await p.locator('.tl-auth-message').filter({hasText:/подтверди регистрацию/}).waitFor();
  await button(p,'ОТПРАВИТЬ ПИСЬМО ПОВТОРНО');
  await p.locator('.tl-auth-message').filter({hasText:/повторно/}).waitFor();
  await button(p,'Вернуться ко входу');
  await button(p,'Забыли пароль?');
  await p.click('.tl-auth-submit');
  await p.locator('.tl-auth-message').filter({hasText:/для восстановления/}).waitFor();
  await button(p,'Вернуться ко входу');
  await p.click('.tl-auth-submit');
  await p.locator('.tl-account-button').waitFor();
  await button(p,'ПРОФИЛЬ');
  await p.locator('.profile-save:enabled').waitFor();
  await p.locator('.profile-field input').first().fill('30');
  await p.getByRole('checkbox').check();
  await p.locator('.profile-save').click();
  await p.getByText(/профиль сохранён/).waitFor();
  assert.equal(settings.user_id,user.id);
  await button(p,'КОНСТРУКТОР');
  await pick(p);
  await p.locator('.mod-picker-trigger').first().click();
  const search=p.locator('.mod-search input');
  await search.fill('zz-empty-option');
  await p.locator('.mod-options-empty').waitFor();
  await search.fill('');
  await p.locator('.mod-options-list .mod-option').first().click();
  await p.locator('.mod-picker-trigger.has-mod').first().click();
  await p.locator('.mod-option-remove').click();
  assert.equal(await p.locator('.mod-picker-trigger.has-mod').count(),0);
  await button(p,'Выбранное');
  await p.locator('.generator-sbeu').click();
  await p.locator('.installed-list li').first().waitFor();
  await p.locator('.build-actions button').click();
  assert.equal(await p.locator('.mod-picker-trigger.has-mod').count(),0);
  await p.locator('.generator-meta').click();
  await p.locator('.installed-list li').first().waitFor();
  await button(p,'Сохранить сборку');
  await p.getByLabel('Название сборки').fill('Пример');
  await button(p,'Записать');
  await button(p,'КВЕСТЫ');
  await p.locator('.planner summary').waitFor();
  await p.locator('.quest-row').first().click();
  assert.equal(await p.locator('.quest-edit-button').count(),0);
  const saved=p.waitForResponse(res=>res.url().includes('/rest/v1/quest_progress')&&res.request().method()==='POST');
  await p.click('.quest-complete-button');
  await saved;
  assert.ok([...progress.values()].some(row=>row.completed&&row.user_id===user.id));
  await button(p,'ПРОФИЛЬ');
  await p.locator('.profile-save:enabled').waitFor();
  assert.equal(await p.locator('.profile-field input').first().inputValue(),'30');
  await button(p,'КВЕСТЫ');
  await p.locator('.quest-complete-button.is-done').waitFor();
  await p.click('.tl-account-button');
  await button(p,'Выйти из аккаунта');
  await p.locator('.tl-login-button').waitFor();
  await p.locator('.tl-auth-backdrop').waitFor({state:'detached'});
  await p.locator('.planner summary').waitFor();
  assert.equal(await p.locator('.quest-complete-button.is-done').count(),0);
  await button(p,'ПРОФИЛЬ');
  await p.locator('.profile-save:enabled').waitFor();
  assert.equal(await p.locator('.profile-field input').first().inputValue(),'');
  for(const name of ['signup','resend','recover','token','logout'])assert.ok(calls.includes('POST /auth/v1/'+name));
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('Simulated registration, login, profile, build, progress, logout and guest isolation OK');
}
try {
  await account();
  for(const [w,h] of [[360,800],[768,1024],[1920,1080]])await offline(w,h);
  if(problems.length)console.log(JSON.stringify(problems).slice(0,860));
  await failures();
  assert.deepEqual(problems,[]);
}finally{await browser.close()}
