import {copyFile,readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
// Canonical project address returned by its provider. Never accept workflow
// variables, query strings, environment overrides or aliases for login.
const gate='https://dj-vulcao-preview.pages.dev/_dj/sign-in';
const out=new URL('../_site/',import.meta.url);
await mkdir(out,{recursive:true});
if((await readdir(out)).length)throw Error('The output directory must be empty.');
const source=await readFile(new URL('../site/index.html',import.meta.url),'utf8');
if(source.split('@@GATE_URL@@').length!==2)throw Error('Expected one fixed sign-in link.');
await writeFile(new URL('index.html',out),source.replace('@@GATE_URL@@',gate),{flag:'wx'});
await copyFile(new URL('../site/access.css',import.meta.url),new URL('access.css',out));
await writeFile(new URL('.nojekyll',out),'',{flag:'wx'});
if((await readdir(out)).sort().join(',')!=='.nojekyll,access.css,index.html')throw Error('Unexpected output file.');
