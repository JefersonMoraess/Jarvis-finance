import { financialInsights, learnCategory } from './analysis.mjs';
import { readImageText } from './ocr.mjs';
import { paymentLabels, readReceipt } from './receipt.mjs';
import { setupAnnualDashboard } from './annual.mjs';

const U='https://rcuscivxnvdjypxevtnm.supabase.co',K='sb_publishable_GtVROiHZK366GI7lVhziXw_jIYaf-5X',E=x=>document.getElementById(x),money=x=>Number(x).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),today=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};let s,f,rows=[],cats=[],liveForecasts=null;const status=(message,isError=false)=>feedback('status',message,isError);async function req(p,m='GET',b){let h={apikey:K};if(s)h.Authorization='Bearer '+s.access_token;if(b!==undefined)h['Content-Type']='application/json';if(m==='POST'&&p.startsWith('/rest'))h.Prefer='return=representation';let r=await fetch(U+p,{method:m,headers:h,body:b===undefined?undefined:JSON.stringify(b)}),t=await r.text(),d=t?JSON.parse(t):null;if(!r.ok)throw Error(d?.message||d?.msg||d?.error_description||r.status);return d}const db=(t,m='GET',b,q='')=>req('/rest/v1/jarvis_'+t+(q?'?'+q:''),m,b);const pageButtons = [...document.querySelectorAll('[data-page]')];
const previousPages = [];
let activePage = 'home';

function show(page, remember = true) {
  if (page !== activePage) {
    if (remember) previousPages.push(activePage);
    activePage = page;
    window.scrollTo(0, 0);
  }
  for (const button of pageButtons) {
    const selected = button.dataset.page === page;
    E(button.dataset.page).hidden = !selected;
    button.setAttribute('aria-current', selected ? 'page' : 'false');
  }
  E('backbar').hidden = previousPages.length === 0;
  if (page === 'annual') annualDashboard.show();
}

for (const button of pageButtons) button.onclick = () => show(button.dataset.page);

E('back').onclick = () => {
  const page = previousPages.pop();
  if (!page) return;
  show(page, false);
  if (E('backbar').hidden) {
    pageButtons.find(button => button.dataset.page === page)?.focus({ preventScroll: true });
  }
};

function list(id,a,fn){E(id).replaceChildren();for(let x of a){let p=document.createElement('p');p.textContent=fn(x);E(id).append(p)}if(!a.length)E(id).textContent='Nenhum registro.'}async function load(){let q='family_id=eq.'+f.id;[rows,cats]=await Promise.all([db('transactions','GET',undefined,q+'&order=happened_on.desc&limit=1000'),db('categories','GET',undefined,q)]);let c=E('category');c.replaceChildren(new Option('Outros',''));cats.forEach(x=>c.add(new Option(x.name,x.id)));let cards=await db('cards','GET',undefined,q),inv=await db('invoices','GET',undefined,q);let ic=E('importcard'),previous=ic.value;ic.replaceChildren(new Option('Selecione o cartão',''));cards.forEach(x=>ic.add(new Option(x.name+' '+(x.last_four||''),x.id)));ic.value=previous;list('cardlist',cards,x=>x.name+' · '+(x.institution||'')+' · '+(x.last_four||'')+' · vence dia '+(x.due_day||'—'));list('invoices',inv,x=>x.period_month+' · '+(cards.find(c=>c.id===x.card_id)?.name||'Cartão')+' · Informado: '+money(x.stated_total||0)+' · Registrado: '+money(rows.filter(t=>t.invoice_id===x.id).reduce((a,t)=>a+Number(t.amount),0))+' · Diferença: '+money(Number(x.stated_total||0)-rows.filter(t=>t.invoice_id===x.id).reduce((a,t)=>a+Number(t.amount),0)));render();await planning();renderInsights()}function render(){let a=rows.filter(x=>(x.period_month||x.happened_on).slice(0,7)===E('month').value),i=a.filter(x=>x.kind==='income').reduce((v,x)=>v+Number(x.amount),0),d=a.filter(x=>x.kind==='expense').reduce((v,x)=>v+Number(x.amount),0);E('balance').textContent=money(i-d);E('income').textContent=money(i);E('expense').textContent=money(d);list('history',a,x=>[x.happened_on,x.description,money(x.amount),paymentLabels[x.payment_method]].filter(Boolean).join(' · '))}E('month').onchange=()=>{render();renderInsights()};E('login').onsubmit=async e=>{e.preventDefault();try{s=await req('/auth/v1/token?grant_type=password','POST',{email:E('email').value,password:E('pw').value});let a=await db('families','GET',undefined,'select=id,name&limit=2');if(a.length!==1)throw Error('Área familiar não configurada ou ambígua. Use a versão anterior para configurar o acesso.');f=a[0];await load();E('auth').hidden=true;E('app').hidden=false;E('pw').value='';status('');show('home');syncSheets();}catch{ s=null;status('Não foi possível entrar. Confira seu e-mail, sua senha e o acesso à família.', true);}};E('logout').onclick=async()=>{try{await req('/auth/v1/logout?scope=local','POST')}finally{location.replace('/')}};function form(id, save) {
  const formElement = E(id);
  const buttons = [...formElement.querySelectorAll('button')];
  let saving = false;

  formElement.addEventListener('reset', () => {
    status('');
    if (id === 'tx') {
      E('date').defaultValue = today();
      queueMicrotask(() => E('kind').onchange());
    }
  });

  formElement.onsubmit = async event => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    for (const button of buttons) button.disabled = true;
    try {
      await save();
      formElement.reset();
      try {
        await load();
        status('Registro salvo.');
      } catch {
        status('Registro salvo. Não foi possível atualizar a tela.', true);
      }
    } catch (error) {
      status(error.message, true);
    } finally {
      saving = false;
      for (const button of buttons) button.disabled = false;
    }
  };
}
form('tx', () => db('transactions', 'POST', {
  family_id: f.id,
  happened_on: E('date').value,
  description: E('desc').value,
  kind: E('kind').value,
  amount: Number(E('amount').value),
  category_id: E('category').value || null,
  payment_method: E('kind').value === 'expense' ? E('paymentmethod').value || null : null,
  created_by: s.user.id,
}));
E('kind').onchange = () => {
  E('paymentmethod').disabled = E('kind').value !== 'expense';
};form('cat',()=>db('categories','POST',{family_id:f.id,name:E('catname').value,kind:'both'}));form('card',()=>db('cards','POST',{family_id:f.id,name:E('cardname').value,institution:E('bank').value,last_four:E('last').value||null,due_day:Number(E('due').value)||null}));E('date').defaultValue = today();
E('month').value = today().slice(0, 7);

let objectUrl;
let candidates = [];
let importBusy = false;
const importFields = ['file', 'extract', 'clearimport', 'extracted', 'competence', 'importcard',
  'invoicetotal', 'invoicedue', 'parse', 'approve', 'receiptlaunch'];

function setImportBusy(busy) {
  importBusy = busy;
  for (const id of importFields) E(id).disabled = busy;
  for (const field of E('review').querySelectorAll('input, select')) field.disabled = busy;
  if (!busy) E('receiptlaunch').disabled = !E('extracted').value.trim();
}

function resetReview() {
  candidates = [];
  E('review').replaceChildren();
  E('approve').hidden = true;
  feedback('reviewstatus', '');
}

function resetDocument() {
  E('extracted').value = '';
  E('receiptresult').hidden = true;
  feedback('ocrstatus', '');
  resetReview();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
  E('preview').hidden = true;
  E('preview').removeAttribute('src');
}

E('file').onchange = () => {
  const file = E('file').files[0];
  resetDocument();
  E('filename').textContent = file?.name ?? '';
  if (file?.type.startsWith('image/')) {
    objectUrl = URL.createObjectURL(file);
    E('preview').src = objectUrl;
    E('preview').hidden = false;
  }
};

E('clearimport').onclick = () => {
  if (importBusy) return;
  E('file').value = '';
  E('file').onchange();
  E('competence').value = today().slice(0, 7);
  for (const id of ['importcard', 'invoicetotal', 'invoicedue']) E(id).value = '';
  E('file').focus();
};

for (const id of ['budget', 'price', 'parts']) {
  E(id).oninput = () => {
    const amount = Number(E('price').value) / Math.max(1, Math.floor(Number(E('parts').value) || 1));
    E('simulation').textContent = 'Parcela: ' + money(amount) + ' · Restante: ' + money(Number(E('budget').value) - amount);
  };
}

E('clearsimulation').onclick = () => {
  E('budget').value = '';
  E('price').value = '';
  E('parts').value = E('parts').defaultValue;
  E('simulation').textContent = '';
  E('budget').focus();
};

function feedback(id, message, isError = false) {
  const element = E(id);
  element.classList.toggle('feedback-error', isError);
  element.textContent = message;
}

async function readPdfText(file) {
  const pdf = await import('/preview/vendor/pdf.mjs');
  pdf.GlobalWorkerOptions.workerSrc = '/preview/vendor/pdf.worker.mjs';
  const doc = await pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useWasm: false,
    disableFontFace: true,
  }).promise;
  try {
    if (doc.numPages > 30) throw new Error('O PDF deve ter no máximo 30 páginas.');
    const pages = [];
    for (let number = 1; number <= doc.numPages; number++) {
      feedback('ocrstatus', 'Lendo página ' + number + '…');
      const page = await doc.getPage(number);
      const text = await page.getTextContent();
      pages.push(text.items.map(item => item.str + (item.hasEOL ? '\n' : ' ')).join(''));
    }
    const text = pages.join('\n').trim();
    if (!text) throw new Error('PDF sem texto selecionável. Envie as páginas como imagens.');
    return text;
  } finally {
    await doc.destroy();
  }
}

E('extract').onclick = async () => {
  if (importBusy) return;
  const input = E('file');
  const file = input.files[0];
  if (!file) return feedback('ocrstatus', 'Escolha uma foto, um print ou um PDF.', true);
  if (file.size > 15 * 1024 * 1024) return feedback('ocrstatus', 'O arquivo deve ter até 15 MB.', true);

  setImportBusy(true);
  feedback('ocrstatus', 'Carregando leitor no aparelho…');
  try {
    let text;
    if (file.type === 'application/pdf') {
      text = await readPdfText(file);
    } else if (file.type.startsWith('image/')) {
      try {
        text = await readImageText(file, progress => feedback('ocrstatus', 'Lendo imagem… ' + progress + '%'));
      } catch {
        throw new Error('Confira se a imagem abre na galeria e tente novamente com um JPG ou PNG.');
      }
      if (!text) throw new Error('Nenhum texto foi encontrado. Tente um print mais nítido ou cole o texto abaixo.');
    } else {
      throw new Error('Use uma imagem ou um PDF.');
    }
    E('extracted').value = text;
    E('receiptresult').hidden = !file.type.startsWith('image/');
    if (!E('receiptresult').hidden) renderReceipt();
    resetReview();
    feedback('ocrstatus', 'Texto extraído. Confira os dados antes de continuar.');
  } catch (error) {
    feedback('ocrstatus', 'Falha na leitura. ' + error.message, true);
  } finally {
    setImportBusy(false);
  }
};

function renderReceipt() {
  const receipt = readReceipt(E('extracted').value);
  E('receipttotal').textContent = receipt.amount === null ? 'A conferir' : money(receipt.amount);
  E('receiptmethod').textContent = receipt.multipleMethods ? 'Mais de uma forma · confira' :
    paymentLabels[receipt.paymentMethod] ?? 'A conferir';
  E('receiptlaunch').disabled = importBusy || !E('extracted').value.trim();
  return receipt;
}

E('extracted').addEventListener('input', () => {
  if (!E('receiptresult').hidden) renderReceipt();
});

E('receiptlaunch').onclick = () => {
  const receipt = renderReceipt();
  E('kind').value = 'expense';
  E('kind').onchange();
  E('amount').value = receipt.amount === null ? '' : receipt.amount.toFixed(2);
  E('paymentmethod').value = receipt.paymentMethod ?? '';
  status('');
  show('add');
  E('desc').focus();
};

E('competence').value=today().slice(0,7);E('parse').onclick=()=>{if(importBusy)return;resetReview();let month=E('competence').value;if(!month){feedback('reviewstatus', 'Informe a competência.', true);E('approve').hidden=true;return}for(let line of E('extracted').value.split(/\r?\n/)){let m=line.trim().match(/^(\d{2})[\/.-](\d{2})(?:[\/.-](\d{4}))?\s+(.+?)\s+(?:R\$\s*)?([\d.]+,\d{2})$/);if(!m||/pagamento|estorno|crédito|saldo|total|reembolso/i.test(m[4]))continue;let y=m[3]||month.slice(0,4);if(!m[3]&&Number(m[2])>Number(month.slice(5)))y=String(Number(y)-1);let date=y+'-'+m[2]+'-'+m[1],dt=new Date(date+'T12:00:00');if(isNaN(dt)||dt.toISOString().slice(0,10)!==date)continue;let amount=Number(m[5].replace(/\./g,'').replace(',','.'));if(!(amount>0))continue;let p=m[4].match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);let box=document.createElement('section'),check=document.createElement('input');check.type='checkbox';let label=document.createElement('label');label.textContent='Selecionar despesa';label.prepend(check);box.append(label);function field(type,value){let el=document.createElement('input');el.type=type;el.value=value;box.append(el);return el}let d=field('date',date),desc=field('text',m[4]),v=field('number',amount);v.min='.01';v.step='.01';let cat=document.createElement('select');cat.add(new Option('Outros',''));cats.filter(x=>x.kind!=='income').forEach(x=>cat.add(new Option(x.name,x.id)));let suggestion=suggestCategory(m[4]);let match=cats.find(x=>x.kind!=='income'&&x.name.toLowerCase()===suggestion.toLowerCase());if(match)cat.value=match.id;box.append(cat);let hint=document.createElement('small');hint.textContent='Categoria sugerida: '+suggestion+(match?'':' (cadastre a categoria para utilizá-la)');box.append(hint);let note=document.createElement('small');note.textContent=p?'Parcela sugerida: '+p[0]+' (confira na descrição)':'Sem parcela identificada';box.append(note);E('review').append(box);candidates.push({check,d,desc,v,cat,box})}E('approve').hidden=!candidates.length;feedback('reviewstatus', candidates.length ? candidates.length+' sugestões. Confira datas, valores e total da fatura.' : 'Nenhuma despesa foi identificada. Confira o texto ou use Lançar para registrar a despesa.', !candidates.length)};E('approve').onclick=async()=>{if(importBusy)return;setImportBusy(true);let saved=0,skipped=0;try{let card=E('importcard').value,period=E('competence').value+'-01',total=E('invoicetotal').value;if(!card||!total||!E('competence').value||!candidates.some(x=>x.check.checked))throw Error('Selecione cartão, competência, total e despesas.');let invoices=await db('invoices','GET',undefined,'family_id=eq.'+f.id+'&card_id=eq.'+card+'&period_month=eq.'+period);let invoice=invoices[0];if(invoice&&Number(invoice.stated_total)!==Number(total))throw Error('Já existe fatura com total diferente. Confira antes de importar.');if(!invoice){await db('invoices','POST',{family_id:f.id,card_id:card,period_month:period,stated_total:Number(total),due_date:E('invoicedue').value||null,payment_status:'open',source:'manual review'});invoice=(await db('invoices','GET',undefined,'family_id=eq.'+f.id+'&card_id=eq.'+card+'&period_month=eq.'+period))[0]}if(!invoice)throw Error('Fatura não encontrada.');for(let c of candidates.filter(x=>x.check.checked)){let date=c.d.value,description=c.desc.value.trim(),amount=Number(c.v.value);if(!date||!description||!(amount>0))throw Error('Revise os campos selecionados.');let q='family_id=eq.'+f.id+'&invoice_id=eq.'+invoice.id+'&happened_on=eq.'+date+'&kind=eq.expense&amount=eq.'+amount+'&description=eq.'+encodeURIComponent('"'+description.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"');let existing=await db('transactions','GET',undefined,q);if(existing.length){skipped++;c.check.checked=false;continue}await db('transactions','POST',{family_id:f.id,happened_on:date,description,kind:'expense',amount,category_id:c.cat.value||null,period_month:period,card_id:card,invoice_id:invoice.id,...parcel(description),created_by:s.user.id});saved++;c.check.checked=false;c.box.classList.add('reviewed')}await load();feedback('reviewstatus', saved+' despesas salvas · '+skipped+' possíveis duplicidades ignoradas.')}catch(e){feedback('reviewstatus', saved ? saved+' despesas salvas antes da falha. '+e.message : e.message, true)}finally{setImportBusy(false)}};
function parcel(d){let m=d.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})\b/);return m&&+m[1]>0&&+m[2]>=+m[1]?{installment_number:+m[1],installment_count:+m[2]}:{}}async function planning(){
  if (savedForecasts === null) {
    try {
      const forecasts = await db('forecasts','GET',undefined,'family_id=eq.'+f.id+'&order=period_month.asc');
      const numeric = value => value == null || value === '' ? null : Number(value);
      savedForecasts = forecasts.map(row => {
        const income = numeric(row.expected_income);
        const expense = numeric(row.expected_expense);
        const reserve = numeric(row.reserve);
        return {
          period: row.period_month.slice(0, 7),
          income, expense, reserve,
          available: [income, expense, reserve].every(Number.isFinite) ? income - expense - reserve : null,
        };
      });
      if (!liveForecasts) renderForecasts(savedForecasts, 'Última projeção gravada no aplicativo');
    } catch {
      feedback('forecastsummary', 'Projeção gravada indisponível.', true);
    }
  }
  let goals=await db('goals','GET',undefined,'family_id=eq.'+f.id);list('goallist',goals,x=>x.name+' · '+money(x.saved_amount)+' de '+money(x.target_amount));let now=today().slice(0,7),months=Array.from({length:12},(_,i)=>{let d=new Date(now+'-01T12:00:00');d.setMonth(d.getMonth()+i);return {month:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),total:0}});let latest=new Map();for(let x of rows){if(x.kind!=='expense'||!x.installment_count||!x.installment_number)continue;let k=[x.card_id||'',x.description.replace(/\b\d{1,2}\s*\/\s*\d{1,2}\b/g,'').trim(),x.amount,x.installment_count].join('|');let old=latest.get(k);if(!old||x.installment_number>old.installment_number)latest.set(k,x)}for(let x of latest.values()){let base=(x.period_month||x.happened_on).slice(0,7);for(let i=1;i<=x.installment_count-x.installment_number;i++){let d=new Date(base+'-01T12:00:00');d.setMonth(d.getMonth()+i);let m=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');let row=months.find(z=>z.month===m);if(row)row.total+=Number(x.amount)}}list('projection',months,x=>x.month+' · '+money(x.total))}form('goal',()=>db('goals','POST',{family_id:f.id,name:E('goalname').value,target_amount:Number(E('target').value),saved_amount:Number(E('saved').value)}));
function suggestCategory(d){const learned=learnCategory(d,rows,cats);if(learned)return learned;let rules=[[/netflix|spotify|crunchyroll|google one|chatgpt/i,'Assinaturas'],[/supermercado|unisuper|atacad[aã]o/i,'Supermercado'],[/posto|combust[ií]vel|uber/i,'Transporte'],[/farm[aá]cia|drogaria/i,'Saúde'],[/pet shop|recanto do gato/i,'Pet'],[/playstation|xbox|steam/i,'Games'],[/kabum|samsung|celltronics/i,'Eletrônicos'],[/restaurante|piatto|kalzone|arcos dourados/i,'Alimentação'],[/escola|faculdade/i,'Educação']];return rules.find(x=>x[0].test(d))?.[1]||'Outros'}


function renderForecasts(forecasts, source) {
  feedback('forecastsummary', forecasts.length ? source : 'Nenhuma projeção disponível.');
  const value = n => n === null ? 'a preencher' : money(n);
  list('forecastlist', forecasts, row =>
    row.period + ' · Receita ' + value(row.income) + ' · Saldo livre ' + value(row.available));
}

async function syncSheets() {
  if (!s || E('syncbutton').disabled) return;
  E('syncbutton').disabled = true;
  feedback('syncstatus', 'Consultando Google Planilhas…');
  forecastError = '';
  feedback('projectederror', '');
  try {
    const response = await fetch('/api/sheets', {
      headers: { Authorization: 'Bearer ' + s.access_token },
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    liveForecasts = data.forecasts;
    renderForecasts(liveForecasts, 'Projeção atualizada do Google Planilhas');
    const value = n => n === null ? 'a preencher' : money(n);
    list('sheettransactions', data.transactions, row =>
      [row.date || row.period, row.description, row.category, value(row.amount), row.status].filter(Boolean).join(' · '));
    list('sheetinvoices', data.invoices, row => [
      row.period, row.bank, row.lastFour && 'final ' + row.lastFour, row.due && 'vence ' + row.due,
      'Total ' + value(row.total), 'Registrado ' + value(row.recorded),
      'Diferença ' + value(row.difference), row.status,
    ].filter(Boolean).join(' · '));
    feedback('syncstatus', new Date(data.fetchedAt).toLocaleString('pt-BR') +
      ' · Lançamentos na planilha: ' + data.transactionCount + ' · Faturas na planilha: ' + data.invoiceCount);
    renderInsights();
  } catch (error) {
    forecastError = 'Não foi possível atualizar a projeção do Google Planilhas.';
    feedback('syncstatus', error.message, true);
  } finally {
    E('syncbutton').disabled = false;
    if (!E('annual').hidden) annualDashboard.renderProjection();
  }
}
E('syncbutton').onclick = syncSheets;

let savedForecasts = null;
let forecastError = '';

const annualDashboard = setupAnnualDashboard({
  get: E,
  feedback,
  year: Number(today().slice(0, 4)),
  getCategories: () => cats,
  getForecasts: year => {
    const prefix = year + '-';
    const live = liveForecasts?.filter(row => row.period.startsWith(prefix)) ?? [];
    if (live.length) return { rows: live, label: 'Google Planilhas', error: forecastError };
    const stored = savedForecasts?.filter(row => row.period.startsWith(prefix)) ?? [];
    return { rows: stored, label: 'Projeção gravada no aplicativo', error: forecastError };
  },
  loadTransactions: params => {
    params.append('family_id', 'eq.' + f.id);
    return db('transactions', 'GET', undefined, params.toString());
  },
  refreshForecasts: syncSheets,
});


function renderInsights() {
  const month = E('month').value;
  const result = financialInsights({ rows, categories: cats, month, forecasts: liveForecasts ?? [] });
  const insights = [];
  E('insightperiod').textContent = 'Competência ' + month;
  const comparison = E('comparison');
  comparison.replaceChildren();
  if (result.count) {
    const maximum = Math.max(result.income, result.expense, 1);
    for (const [name, cents] of [['Receitas', result.income], ['Despesas', result.expense]]) {
      const label = document.createElement('label');
      label.textContent = name + ' · ' + money(cents / 100);
      const meter = document.createElement('meter');
      meter.min = 0;
      meter.max = maximum;
      meter.value = cents;
      label.append(meter);
      comparison.append(label);
    }
    insights.push('Resultado registrado: ' + money(result.balance / 100));
    if (result.largest) insights.push('Maior grupo de despesas: ' + result.largest[0] +
      ' · ' + money(result.largest[1] / 100));
  } else {
    comparison.textContent = 'Nenhuma movimentação registrada.';
    insights.push('Nenhuma movimentação registrada para este mês.');
  }
  if (result.forecast?.available != null) {
    insights.push('Saldo livre projetado na planilha: ' + money(result.forecast.available));
  }
  list('insightlist', insights, value => value);
}

E('reset').onclick = async () => {
  const field = E('email');
  if (!field.value || !field.reportValidity()) {
    field.focus();
    status('Informe seu e-mail para receber o link.', true);
    return;
  }
  try {
    await req('/auth/v1/recover?redirect_to=' + encodeURIComponent('https://jarvis-finance-tan.vercel.app/'),
      'POST', { email: field.value.trim() });
    status('Confira sua caixa de entrada para definir a senha.');
  } catch {
    status('O link não pôde ser solicitado agora. Tente novamente mais tarde.', true);
  }
};

const recovery = new URLSearchParams(location.hash.slice(1));
const hashType = recovery.has('recuperar') ? 'recovery' : 'invite';
const linkHash = recovery.get(hashType === 'recovery' ? 'recuperar' : 'convite') ?? '';
const tokenHash = /^[A-Za-z0-9_-]{32,128}$/.test(linkHash) ? linkHash : null;
let setupToken = ['invite', 'recovery'].includes(recovery.get('type')) ? recovery.get('access_token') : null;

if (tokenHash || setupToken) {
  history.replaceState(null, '', location.pathname);
  E('auth').hidden = true;
  E('recovery').hidden = false;
  E('newpassword').onsubmit = async event => {
    event.preventDefault();
    const button = event.target.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      if (!setupToken) {
        const verified = await req('/auth/v1/verify', 'POST', { token_hash: tokenHash, type: hashType });
        setupToken = verified.access_token;
      }
      if (!setupToken) throw new Error('Missing password setup session');
      s = { access_token: setupToken };
      await req('/auth/v1/user', 'PUT', { password: E('newpw').value });
      await req('/auth/v1/logout?scope=local','POST').catch(() => {});
      setupToken = null;
      E('newpw').value = '';
      E('recovery').hidden = true;
      E('auth').hidden = false;
      status('Senha definida. Entre com seu e-mail e a nova senha.');
    } catch (error) {
      if (!setupToken || /expired|session|jwt/i.test(error.message)) {
        status('O link de acesso expirou ou já foi usado. Solicite um novo link.', true);
      } else {
        status('Não foi possível salvar a senha. Tente uma senha diferente com pelo menos 12 caracteres.', true);
      }
    } finally {
      s = null;
      button.disabled = false;
    }
  };
}
