import { test, expect } from '@playwright/test';
import { readFile, access } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const review = process.env.FLOW_REVIEW_PATH;
test('2K review separates ready families, unfinished work and prior approvals',async({page})=>{
  const input=process.env.FLOW_EDITION_PATH;
  test.skip(!input,'Set FLOW_EDITION_PATH to the native 2K page');
  const folder=path.dirname(input);
  const {rows,total,complete}=JSON.parse(await readFile(path.join(folder,'review.json'),'utf8'));
  const {decisions}=JSON.parse(await readFile(path.join(folder,'owner.json'),'utf8'));
  const filled=rows.filter(r=>!r.pending);
  expect(filled.every(r=>[1024,2048].includes(r.size))).toBe(true);
  expect(new Set(filled.map(r=>r.sha256)).size).toBe(filled.length);
  const hashes=new Map(filled.map(r=>[r.key,r.sha256]));
  const queue=JSON.parse(await readFile(path.join(folder,'queue.json'),'utf8'));
  expect(new Set(queue.map(j=>j.id)).size).toBe(total-complete);
  for(const j of queue){
    expect(hashes.has(j.key)).toBe(false);
    expect(j.inputs.length).toBeGreaterThan(0);
    expect(j.inputs.every(i=>i.key.startsWith(j.id+'-')||j.refs.includes(i.key))).toBe(true);
    for(const parent of j.needs){
      expect(j.inputs.find(i=>i.key===parent)?.sha256).toEqual(hashes.get(parent));
      expect(hashes.has(parent)).toBe(true);
    }
  }
  for(const r of filled.filter(r=>r.state==='checked'&&r.stage===2)){
    expect(r.parents).toEqual([hashes.get(r.id+'-D1'),hashes.get(r.id+'-D3')]);
  }
  await page.goto(pathToFileURL(path.resolve(input)).href);
  await expect(page.locator('.waiting')).toHaveCount(total*3-filled.length);
  for(const size of [1024,2048]){
    const count=filled.filter(r=>r.size===size).length;
    await expect(page.locator('#counts')).toContainText(count+' gốc '+size/1024+'K');
    await expect(page.locator('p.source').filter({hasText:'Gốc '+size/1024+'K'})).toHaveCount(count);
  }
  await expect(page.locator('section .actions')).toHaveCount(filled.length);
  await expect(page.locator('h2 button')).toHaveCount(complete);
  const filter=page.getByLabel('Lọc bộ Pet');
  for(const [label,count] of [['Đủ ba dạng',complete],['Chờ bổ sung',total-complete],['Đã duyệt cả bộ',new Set(decisions.map(d=>d.key.split('-')[0])).size]]){
    await filter.selectOption({label});
    await expect(page.locator('article:not([hidden])')).toHaveCount(count);
  }
  const wait=page.waitForEvent('download');
  await page.getByText('Tải kết quả duyệt').click();
  const exported=JSON.parse(await readFile(await (await wait).path(),'utf8')).decisions;
  expect(exported).toEqual(decisions.map(({key,sha256,status,note})=>({key,sha256,status,note})).sort((a,b)=>a.key.localeCompare(b.key)));
});
test('rebuilt families carry only verified owner votes and trace both endpoints',async({page})=>{
  const input=process.env.CHAIN_REVIEW_PATH;
  test.skip(!input,'Set CHAIN_REVIEW_PATH to a completed rebuilt batch');
  const folder=path.dirname(input);
  const {rows}=JSON.parse(await readFile(path.join(folder,'review.json'),'utf8'));
  const {decisions}=JSON.parse(await readFile(path.join(folder,'owner.json'),'utf8'));
  const approved=decisions.filter(v=>v.status==='approved').sort((a,b)=>a.key.localeCompare(b.key));
  const byKey=new Map(rows.map(r=>[r.key,r]));
  expect(new Set(rows.map(r=>r.sha256)).size).toBe(rows.length);
  for(const r of rows.filter(r=>r.state==='checked'&&r.stage===2)){
    expect(r.parents).toEqual([byKey.get(r.id+'-D1').sha256,byKey.get(r.id+'-D3').sha256]);
  }
  await page.goto(pathToFileURL(path.resolve(input)).href);
  await expect(page.locator('article')).toHaveCount(rows.length/3);
  await expect(page.locator('.art img.pet')).toHaveCount(rows.length);
  for(const href of await page.locator('a,img').evaluateAll(els=>els.map(x=>x.href||x.src).filter(x=>x.startsWith('file:'))))await access(new URL(href));
  const exported=async()=>{
    const download=page.waitForEvent('download');
    await page.getByText('Tải kết quả duyệt').click();
    return JSON.parse(await readFile(await (await download).path(),'utf8')).decisions;
  };
  expect(await exported()).toEqual(approved);
  const filter=page.getByLabel('Lọc bộ Pet');
  await filter.selectOption({label:'Có ghi chú trước'});
  await expect(page.locator('article:not([hidden])')).toHaveCount(new Set(decisions.filter(d=>d.note).map(d=>d.key.slice(0,4))).size);
  await filter.selectOption({index:0});
  await page.getByText('So tỷ lệ',{exact:true}).click();
  await expect(page.locator('body')).toHaveClass(/scale/);
  await expect(page.locator('.pet').first()).toBeVisible();
  await page.screenshot({path:path.join(folder,'review-screen.png')});
  const group=page.locator('article').filter({has:page.locator('h2 button:enabled')}).first();
  const pending=group.locator('section').filter({hasNot:page.locator('[aria-pressed="true"]')}).first();
  await pending.getByText('Cần sửa',{exact:true}).click();
  await group.getByRole('textbox').fill('Giữ nét mặt');
  await group.getByText('Duyệt cả 3 dạng').click();
  await page.reload();
  const out=await exported();
  expect(out.filter(d=>d.status==='revise').map(d=>d.note)).toEqual(['Giữ nét mặt']);
  expect(out).toEqual(expect.arrayContaining(approved));
  expect(out.every(v=>byKey.get(v.key).sha256===v.sha256)).toBe(true);
});
test('one hundred pets share one export and missing art cannot receive votes',async({page})=>{
  const input=process.env.CONCEPT_BATCH_PATH;
  test.skip(!input,'Set CONCEPT_BATCH_PATH to the combined review');
  const report=JSON.parse(await readFile(path.join(path.dirname(input),'review.json'),'utf8'));
  const filled=report.rows.filter(r=>!r.pending).sort((a,b)=>a.key.localeCompare(b.key));
  const complete=report.complete;
  expect(report.rows).toHaveLength(300);
  expect(new Set(filled.map(r=>r.sha256)).size).toBe(filled.length);
  await page.goto(pathToFileURL(path.resolve(input)).href);
  await expect(page.locator('article')).toHaveCount(100);
  await expect(page.locator('article section')).toHaveCount(300);
  await expect(page.locator('.waiting')).toHaveCount(300-filled.length);
  await expect(page.getByRole('button',{name:'Duyệt',exact:true})).toHaveCount(filled.length);
  await expect(page.locator('.art img.pet')).toHaveCount(filled.length);
  for(const href of await page.locator('a').evaluateAll(links=>links.map(a=>a.href).filter(h=>h.startsWith('file:'))))await access(new URL(href));
  const filter=page.getByLabel('Lọc bộ Pet');
  await filter.selectOption({label:'Đủ ba dạng'});
  await expect(page.locator('article:not([hidden])')).toHaveCount(complete);
  await filter.selectOption({index:0});
  const vote=page.locator('section:has(.actions)');
  await vote.first().getByText('Duyệt',{exact:true}).click();
  await vote.last().getByText('Cần sửa',{exact:true}).click();
  await vote.last().getByRole('textbox').fill('Đổi tư thế');
  await page.reload();
  await expect(page.getByRole('status')).toContainText('1 đã duyệt · 1 cần sửa');
  await filter.selectOption({label:'Cần sửa'});
  await expect(page.locator('article:not([hidden])')).toHaveCount(1);
  const download=page.waitForEvent('download');
  await page.getByText('Tải kết quả duyệt').click();
  const {decisions}=JSON.parse(await readFile(await (await download).path(),'utf8'));
  expect(decisions).toHaveLength(2);
  expect(decisions[0]).toMatchObject({key:filled[0].key,sha256:filled[0].sha256,status:'approved'});
  expect(decisions[1]).toMatchObject({key:filled.at(-1).key,sha256:filled.at(-1).sha256,status:'revise',note:'Đổi tư thế'});
  if(complete===100){
    const last=page.locator('article').last();
    await last.getByText('Duyệt cả 3 dạng').click();
    await expect(last.locator('.actions .edit[aria-pressed="true"]')).toHaveCount(1);
    await expect(last.locator('.actions button:not(.edit)[aria-pressed="true"]')).toHaveCount(2);
    await expect(last.getByRole('textbox')).toHaveValue('Đổi tư thế');
    await expect(page.getByRole('status')).toContainText('3 đã duyệt · 1 cần sửa');
  }
});
test('draft keeps unfinished and replacement slots separate from approval',async({page})=>{
  const draft=process.env.FLOW_DRAFT_PATH;
  test.skip(!draft,'Set FLOW_DRAFT_PATH for a private batch in progress');
  await page.goto(pathToFileURL(path.resolve(draft)).href);
  await expect(page.locator('article')).toHaveCount(10);
  await expect(page.locator('article section')).toHaveCount(30);
  await expect(page.getByRole('button',{name:'Duyệt'})).toHaveCount(0);
  const count=await page.locator('.redraw,.downloaded').count();
  await expect(page.locator('.pending')).toHaveCount(30-count);
  await expect(page.locator('img')).toHaveCount(count);
  await expect.poll(()=>page.locator('img').evaluateAll(items=>items.map(i=>i.naturalWidth))).toEqual(Array(count).fill(512));
  for(const uri of await page.locator('a').evaluateAll(items=>items.map(i=>i.href).filter(h=>h.startsWith('file:'))))await access(new URL(uri));
});
test('local batch displays originals, separate aura, persistent votes and export', async ({page})=>{
  test.skip(!review, 'Set FLOW_REVIEW_PATH to a generated private review HTML');
  await page.setViewportSize({width:1100,height:810});
  await page.goto(pathToFileURL(path.resolve(review)).href);
  const forms=page.locator('article section');
  await expect(forms).toHaveCount(30);
  const art=page.locator('a.art');
  for(const uri of await art.evaluateAll(items=>items.map(i=>i.href)))await access(new URL(uri));
  const checkImages=async size=>expect.poll(()=>page.locator('.pet').evaluateAll(items=>items.map(i=>i.naturalWidth))).toEqual(Array(30).fill(size));
  await checkImages(512);
  await expect(page.locator('.aura').first()).toBeHidden();
  await page.getByText('Thử vòng sáng').click();
  await checkImages(240);
  await expect(page.locator('.aura').first()).toBeVisible();
  await page.screenshot({path:path.join(path.dirname(review),'aura.png')});
  await page.getByText('128 px',{exact:true}).click();
  await expect(art.first()).toHaveCSS('width','128px');
  if(process.env.FLOW_APPROVED_PATH){
    const {decisions}=JSON.parse(await readFile(process.env.FLOW_APPROVED_PATH,'utf8'));
    const yes=decisions.filter(v=>v.status==='approved').length;
    await expect(page.getByRole('status')).toHaveText(yes+' đã duyệt · '+(decisions.length-yes)+' cần sửa · '+(30-decisions.length)+' chưa chọn');
    const download=page.waitForEvent('download');
    await page.getByText('Tải kết quả duyệt').click();
    expect(JSON.parse(await readFile(await (await download).path(),'utf8')).decisions).toEqual(decisions);
    if(decisions.length===30)return;
    const fresh=forms.filter({hasNot:page.locator('button[aria-pressed="true"]')});
    const next=await fresh.first().locator('.pet').getAttribute('alt');
    await fresh.first().getByText('Duyệt',{exact:true}).click();
    await page.reload();
    await expect(forms.filter({has:page.getByAltText(next,{exact:true})}).getByText('Duyệt',{exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(page.getByRole('status')).toHaveText((yes+1)+' đã duyệt · '+(decisions.length-yes)+' cần sửa · '+(29-decisions.length)+' chưa chọn');
    return;
  }
  await forms.first().getByText('Duyệt',{exact:true}).click();
  await forms.nth(1).getByText('Cần sửa').click();
  await forms.nth(1).getByRole('textbox').fill('test');
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('1 đã duyệt · 1 cần sửa · 28 chưa chọn');
  const wait=page.waitForEvent('download');
  await page.getByText('Tải kết quả duyệt').click();
  const votes=JSON.parse(await readFile(await (await wait).path(),'utf8')).decisions;
  expect(votes.map(v=>v.status)).toEqual(['approved','revise']);
  expect(votes[1].note).toEqual('test');
});
