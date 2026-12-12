import {resolve} from 'node:path';
process.env.HOST='127.0.0.1';process.env.NITRO_HOST='127.0.0.1';
if(process.argv.includes('--disk'))process.env.DJ_DISK_LIBRARY='1';
if(!process.env.DJ_DATA_DIR)process.env.DJ_DATA_DIR=resolve('.dj-data');
await import('../.output/server/index.mjs');
