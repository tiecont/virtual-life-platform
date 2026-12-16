import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const template = new URL('./original-form-review.html', import.meta.url);
const pet = {
  pet_id: 'vision-0001', name: 'Pet #0001', aliases: ['vision-0002'],
  forms: [{images: [{asset:'0001-form-1'}]},null,{images:[{asset:'0002-form-3'}]}]
};
const data = {
  batchId:'test', catalogSha256:'abc', before:2, imageCount:2, pets:[pet],
  reasons:{[pet.pet_id]:'Test'}, batch:[pet.pet_id], ranks:{}
};

test('review, correct, reload, export and clear a grouping', async ({page}, testInfo) => {
  const file = testInfo.outputPath('index.html');
  const {writeFile} = await import('node:fs/promises');
  const {pathToFileURL} = await import('node:url');
  await writeFile(file,(await readFile(template,'utf8')).replace('__REVIEW_DATA__',JSON.stringify(data)));
  await page.goto(pathToFileURL(file).href);
  const card = page.getByRole('article');
  await card.getByText('Duyệt',{exact:true}).click();
  await page.reload();
  await expect(card.getByText('✓ Đã duyệt')).toBeVisible();
  await card.getByText('Cần sửa').click();
  await card.getByRole('textbox').fill('Kiểm tra Dạng 3');
  await page.reload();
  await expect(card.getByRole('textbox')).toHaveValue('Kiểm tra Dạng 3');
  await page.getByText('Cần sửa · 1').click();
  const download = page.waitForEvent('download');
  await page.getByText('Tải kết quả duyệt (.json)').click();
  const result = JSON.parse(await readFile(await (await download).path(),'utf8'));
  expect(result.decisions).toEqual([{pet_id:pet.pet_id,status:'revise',note:'Kiểm tra Dạng 3',
    forms:[['0001-form-1'],[],['0002-form-3']],unassigned:[]}]);
  await card.getByText('Bỏ chọn').click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Tải kết quả duyệt (.json)')).toBeDisabled();
  await expect(card.getByText('Duyệt',{exact:true})).toBeVisible();
});
