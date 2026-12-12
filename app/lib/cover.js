// Embedded cover art from ID3v2.2/2.3/2.4 tags (MP3). Reads only the tag at the start of the file.
const latin=(b,s,e)=>{let t='';for(let i=s;i<e;i++)t+=String.fromCharCode(b[i]);return t};
const synchsafe=(b,o)=>(b[o]&127)<<21|(b[o+1]&127)<<14|(b[o+2]&127)<<7|(b[o+3]&127);
function sniff(d){if(d.length>3&&d[0]===0xff&&d[1]===0xd8&&d[2]===0xff)return'image/jpeg';if(d.length>8&&d[0]===0x89&&d[1]===0x50&&d[2]===0x4e&&d[3]===0x47)return'image/png';if(d.length>12&&latin(d,0,4)==='RIFF'&&latin(d,8,12)==='WEBP')return'image/webp';return null}
function skipText(b,i,enc){if(enc===1||enc===2){while(i+1<b.length&&!(b[i]===0&&b[i+1]===0))i+=2;return i+2}while(i<b.length&&b[i]!==0)i++;return i+1}
function unsync(b){const o=[];for(let i=0;i<b.length;i++){o.push(b[i]);if(b[i]===0xff&&b[i+1]===0)i++}return Uint8Array.from(o)}
function picture(frame,v22){const enc=frame[0];let i=1;if(v22)i+=3;else{while(i<frame.length&&frame[i]!==0)i++;i++}const type=frame[i++];i=skipText(frame,i,enc);return {type,data:frame.subarray(i)}}
export function extractCover(input){
  const b=input instanceof Uint8Array?input:new Uint8Array(input);
  if(b.length<10||latin(b,0,3)!=='ID3')return null;
  const major=b[3],flags=b[5],size=synchsafe(b,6);if(![2,3,4].includes(major)||size<=0)return null;
  let tag=b.subarray(10,Math.min(b.length,10+size));if(flags&0x80)tag=unsync(tag);
  let p=0;if(flags&0x40&&major>=3){const ext=major===4?synchsafe(tag,0):(tag[0]<<24|tag[1]<<16|tag[2]<<8|tag[3])+4;p=ext}
  const head=major===2?6:10;let best=null;
  while(p+head<=tag.length){
    const id=latin(tag,p,p+(major===2?3:4));if(!/^[A-Z0-9]{3,4}$/.test(id))break;
    const len=major===2?(tag[p+3]<<16|tag[p+4]<<8|tag[p+5]):major===4?synchsafe(tag,p+4):(tag[p+4]<<24|tag[p+5]<<16|tag[p+6]<<8|tag[p+7]);
    if(len<=0||p+head+len>tag.length)break;
    if(id==='APIC'||id==='PIC'){let frame=tag.subarray(p+head,p+head+len);if(major===4&&tag[p+9]&2)frame=unsync(frame);
      try{const pic=picture(frame,major===2);const mime=sniff(pic.data);if(mime&&(!best||(pic.type===3&&best.type!==3)))best={type:pic.type,mime,data:pic.data}}catch{}}
    p+=head+len;
  }
  return best?new Blob([best.data],{type:best.mime}):null;
}
export const coverUrl=bytes=>{const blob=extractCover(bytes);return blob?URL.createObjectURL(blob):null};
