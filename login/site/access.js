import {createApp, h, ref, onMounted, nextTick} from 'vue';
const gate='https://dj-vulcao-preview.pages.dev/_dj/sign-in';
const host=document.querySelector('#login');
const flow=host.dataset.stage==='google';
const wavePath='M2 60h28l5-14 6 29 7-41 8 55 8-72 8 80 10-66 7 50 7-34 6 17 6-6h18l5-13 5 27 6-36 6 50 8-70 8 79 9-61 7 43 7-29 7 17h43';
const App={setup(){
 const target=ref(null),status=ref(flow?'Carregando o login do Google…':''),phase=ref(flow?'loading':'entry');
 const signIn=async({credential}={})=>{
  if(!credential||phase.value==='pending')return;
  phase.value='pending';status.value='Verificando seu acesso…';
  try{const r=await fetch('/_dj/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential})});
   if(r.ok){location.replace('/');return;}
   phase.value='error';status.value=r.status===401?'Acesso não confirmado. Use a conta Google autorizada.':'Não deu para verificar o acesso agora. Tente de novo.';
  }catch{phase.value='error';status.value='Não deu para conectar. Tente de novo.';}
 };
 function ready(){
  if(!flow||phase.value!=='loading'||!window.google?.accounts?.id)return;
  try{google.accounts.id.initialize({client_id:host.dataset.client,nonce:host.dataset.nonce,ux_mode:'popup',callback:signIn});
   google.accounts.id.renderButton(target.value,{theme:'outline',size:'large',width:Math.min(270,target.value.parentElement.clientWidth),shape:'rectangular',text:'continue_with',locale:'pt-BR'});
   phase.value='ready';status.value='';
  }catch{phase.value='error';status.value='O login do Google não ficou disponível. Tente de novo.';}
 }
 onMounted(async()=>{if(!flow)return;await nextTick();ready();window.addEventListener('load',ready,{once:true});setTimeout(()=>{if(phase.value==='loading'){phase.value='error';status.value='O login do Google não carregou. Tente de novo.';}},7000);});
 return ()=> h('main',{class:'frame'},[
  h('section',{class:'mark','aria-hidden':'true'},[
   h('span',{class:'eyebrow'},'OBSERVATÓRIO DO VULCÃO'),h('div',{class:'visual'},[
    h('div',{class:'disc'}),h('svg',{class:'signal',viewBox:'0 0 250 120',fill:'none'},[h('path',{d:wavePath,stroke:'currentColor','stroke-width':2.1,'stroke-linecap':'round','stroke-linejoin':'round'})])]),
   h('div',{class:'foot'},[h('span','ESTÚDIO PARA PC'),h('span','01 / ACESSO')])]),
  h('section',{class:'form-side','aria-labelledby':'title'},[
   h('div',{class:'wordmark'},['DJ',h('b','·'),'VULCÃO']),
   h('p',{class:'chip'},'PRÉVIA PRIVADA'),
   h('h1',{id:'title'},'Entre no estúdio'),
   h('p',{class:'intro'},'Use sua conta Google autorizada para abrir o DJ-VULCÃO.'),
   flow?h('div',{class:'google-area'},[h('div',{ref:target,class:'google-slot'}),h('p',{class:'status',role:'status','aria-live':'polite'},status.value),phase.value==='error'?h('button',{type:'button',class:'retry',onClick:()=>location.reload()},'Tentar novamente'):null]):h('a',{class:'entry',href:gate,rel:'noreferrer'},['Ir para o login',h('span',{'aria-hidden':'true'},'↗')]),
   h('p',{class:'note'},'O estúdio só é carregado depois da verificação de acesso.')])]);
}};
createApp(App).mount(host);
