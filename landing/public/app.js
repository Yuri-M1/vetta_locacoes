const config=window.RODA_CONFIG;
const features=[
 ['car','Veículos','Cadastre sua frota e acompanhe os veículos disponíveis, locados e em manutenção.'],
 ['user','Motoristas','Organize cadastros e acompanhe a situação dos motoristas.'],
 ['key','Locações','Gerencie períodos, valores e registros de aluguel dos veículos.'],
 ['wallet','Financeiro','Acompanhe receitas, valores recebidos, contas a receber e despesas.'],
 ['file','Contratos','Centralize os contratos e acompanhe suas pendências.'],
 ['wrench','Manutenção','Registre manutenções e acompanhe veículos fora de operação.'],
 ['clip','Vistorias','Organize registros de vistoria vinculados à operação.'],
 ['chat','Mensagens','Centralize a comunicação da operação no módulo de mensagens.'],
 ['chart','Relatórios e simulações','Consulte relatórios e utilize as simulações para planejar sua operação.']
];
const container=document.getElementById('features');
features.forEach(([icon,title,desc])=>{const item=document.createElement('article');item.className='feature';item.innerHTML='<div class="feature-icon"><svg aria-hidden="true"><use href="#'+icon+'"></use></svg></div><h3>'+title+'</h3><p>'+desc+'</p>';container.append(item)});
const q=document.getElementById('quantity'), slider=document.getElementById('slider'), total=document.getElementById('total'), breakdown=document.getElementById('breakdown');
const fmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
function update(number){const n=Math.max(1,Math.min(100,Math.round(Number(number)||1)));q.value=n;slider.value=n;total.textContent=fmt.format(n*config.pricePerVehicle);breakdown.textContent=n+' '+(n===1?'veículo':'veículos')+' × '+fmt.format(config.pricePerVehicle);document.getElementById('minus').disabled=n===1;document.getElementById('plus').disabled=n===100;}
slider.addEventListener('input',()=>update(slider.value));q.addEventListener('input',()=>{if(q.value!==''&&Number(q.value)>=1&&Number(q.value)<=100)update(q.value)});q.addEventListener('change',()=>update(q.value));document.getElementById('minus').onclick=()=>update(Number(q.value)-1);document.getElementById('plus').onclick=()=>update(Number(q.value)+1);update(3);
document.getElementById('price-note').textContent=config.priceProvisional?'Valor provisório para simulação. Preço final sujeito à confirmação.':'Mensalidade calculada pela quantidade de veículos.';
if(config.signupUrl){document.querySelectorAll('[data-direct-copy]').forEach(el=>{el.textContent=el.dataset.directCopy;});}
const modal=document.getElementById('modal');
const labels={signup:['Cadastro online','O canal de solicitação de teste gratuito está temporariamente indisponível.'],login:['Acesso à plataforma','O acesso à plataforma está temporariamente indisponível.'],whatsapp:['Suporte via WhatsApp','O canal de suporte está temporariamente indisponível.']};
document.querySelectorAll('[data-action]').forEach(el=>el.addEventListener('click',()=>{const action=el.dataset.action;let url=config[action+'Url'];if(action==='signup'&&!url&&config.whatsappUrl){try{const trialUrl=new URL(config.whatsappUrl);trialUrl.searchParams.set('text',`Olá! Gostaria de solicitar o teste gratuito de ${config.trialDays} dias da Roda Trampo.`);url=trialUrl.href;}catch{}}if(url){try{const parsed=new URL(url,location.href);if(['http:','https:'].includes(parsed.protocol)){location.href=parsed.href;return}}catch{}}document.getElementById('modal-title').textContent=labels[action][0];document.getElementById('modal-text').textContent=labels[action][1];modal.showModal()}));
document.getElementById('modal-ok').onclick=()=>modal.close();
const imageDialog=document.getElementById('image-dialog');document.getElementById('expand').onclick=()=>imageDialog.showModal();
document.querySelectorAll('dialog').forEach(d=>{d.querySelector('.close').onclick=()=>d.close();d.addEventListener('click',e=>{if(e.target===d)d.close()})});
const menu=document.querySelector('.menu'), links=document.getElementById('navlinks');
function closeMenu(){links.classList.remove('open');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Abrir menu')}
menu.onclick=()=>{if(links.classList.contains('open'))closeMenu();else{links.classList.add('open');menu.setAttribute('aria-expanded','true');menu.setAttribute('aria-label','Fechar menu')}};
links.querySelectorAll('a').forEach(a=>a.addEventListener('click',closeMenu));document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()});

// External manual links use the configurable URLs, with the HTML links as a fallback.
document.querySelectorAll("[data-config-link]").forEach(link=>{
  const value=config[link.dataset.configLink];
  if(!value)return;
  try{const url=new URL(value);if(url.protocol==="https:")link.href=url.href;}catch{}
});
