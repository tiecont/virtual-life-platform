const fs=require('fs'),sharp=require('sharp')
const dir=process.argv[2]||'review-hd/input'
const paths=fs.readdirSync(dir).filter(s=>s.endsWith('.png')).sort()
async function run(){
 for(let i=0;i<paths.length;i+=40){
  let comps=[]
  for(let [j,file]of paths.slice(i,i+40).entries()){
   const top=Math.floor(j/8)*151,left=(j%8)*134
   const input=await sharp(dir+'/'+file).resize(132,131,{fit:'contain',background:'#17191d'}).png().toBuffer()
   comps.push({input,left,top},{input:Buffer.from('<svg width="133" height="17"><text x="4" y="14" font-size="12" fill="white">'+file.slice(0,4)+'</text></svg>'),left,top:top+131})
  }
  await sharp({create:{width:1072,height:Math.ceil(comps.length/16)*151,channels:3,background:'#141416'}}).composite(comps).jpeg({quality:90}).toFile('see'+i+'.jpg')
 }
}
run()
