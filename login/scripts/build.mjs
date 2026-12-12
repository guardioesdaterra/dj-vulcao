import {build} from 'esbuild';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
const privateMode=process.argv.length===3&&process.argv[2]==='--gate-fragments';
const out=new URL(privateMode?'../gate-ui/':'../_site/',import.meta.url);
await mkdir(out,{recursive:true});if((await readdir(out)).length)throw Error('Expected empty output directory');
const css=await readFile(new URL('../site/access.css',import.meta.url),'utf8');
const template=await readFile(new URL('../site/index.html',import.meta.url),'utf8');
const result=await build({entryPoints:['site/access.js'],bundle:true,write:false,format:'esm',minify:true,target:'es2022',define:{'process.env.NODE_ENV':'"production"',__VUE_OPTIONS_API__:'true',__VUE_PROD_DEVTOOLS__:'false',__VUE_PROD_HYDRATION_MISMATCH_DETAILS__:'false'},legalComments:'inline'});
const notice=await readFile(new URL('../node_modules/vue/LICENSE',import.meta.url),'utf8');
if(!notice.startsWith('The MIT License (MIT)')||notice.includes('*/'))throw Error('Unexpected Vue license');
const js='/*! Vue.js upstream license\n'+notice+'\n*/\n'+result.outputFiles[0].text;
if(privateMode){await writeFile(new URL('data.mjs',out),`export default ${JSON.stringify({css,template,js})};\n`,{flag:'wx'});}
else{
 const csp="default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";
 const html=template.replace('@@CSP@@',`<meta http-equiv="Content-Security-Policy" content="${csp}">`).replace('@@CSS@@','./access.css').replace('@@JS@@','./access.js').replace('@@GSI@@','').replace('@@DATA@@','');
 for(const [name,bytes] of Object.entries({'index.html':html,'access.css':css,'access.js':js,'.nojekyll':''}))await writeFile(new URL(name,out),bytes,{flag:'wx'});
 if((await readdir(out)).sort().join(',')!=='.nojekyll,access.css,access.js,index.html')throw Error('Unexpected Pages output');
}
