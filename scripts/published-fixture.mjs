// Production checks use a separate browser profile. Block all network writes and Realtime.
export const origin = 'https://jujuneiro.github.io/tarkov-builds/';
export async function published(browser,options={}) {
  const context=await browser.newContext({
    ...options, locale:'ru-RU', serviceWorkers:'block', permissions:[],
  });
  const errors=[], requests=[];
  context.setDefaultTimeout(16000);
  context.setDefaultNavigationTimeout(40000);
  await context.routeWebSocket('**/*',()=>{});
  await context.route('**/*',route=>{
    const req=route.request();
    const url=new URL(req.url());
    if(!['GET','OPTIONS','HEAD'].includes(req.method()) ||
       (url.hostname.endsWith('.supabase.co')&&url.pathname!=='/rest/v1/quests')){
      errors.push('blocked request '+req.method());
      return route.abort();
    }
    return route.continue();
  });
  context.on('response',res=>{
    const url=new URL(res.url());
    const path=url.hostname.endsWith('.supabase.co')?'Supabase/quests':url.pathname;
    if(url.hostname==='json.tarkov.dev'||path==='Supabase/quests')requests.push([path,res.status()]);
    if(res.status()>=400&&(res.url().startsWith(origin)||path==='Supabase/quests'))errors.push([path,res.status()]);
  });
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.name));
  return { page, errors, requests };
}
