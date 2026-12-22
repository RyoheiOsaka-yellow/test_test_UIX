// Local affine between EPSG:6677 and the viewer frame of each site → $SURVEY_WORK/lp/affine.json
import fs from 'node:fs'; 
const D=Math.PI/180,a=6378137; const out={};
// GRS80 transverse Mercator zone 9 (Krüger series), lat/lon → E,N
function tm(lat,lon){const f=1/298.257222101,n=f/(2-f),k=0.9999,l0=139.83333333333334*D,p0=36*D;const al=[0,n/2-2*n*n/3+5*n**3/16,13*n*n/48-3*n**3/5,61*n**3/240];const A=a/(1+n)*(1+n*n/4+n**4/64)*k;const con=(p)=>Math.sinh(Math.atanh(Math.sin(p))-2*Math.sqrt(n)/(1+n)*Math.atanh(2*Math.sqrt(n)/(1+n)*Math.sin(p)));
 const q=(la,lo)=>{const t=con(la),d=lo-l0,x=Math.atan2(t,Math.cos(d)),e=Math.atanh(Math.sin(d)/Math.sqrt(1+t*t));let N=x,E=e;for(let j=1;j<4;j++){N+=al[j]*Math.sin(2*j*x)*Math.cosh(2*j*e);E+=al[j]*Math.cos(2*j*x)*Math.sinh(2*j*e);}return[A*E,A*N];};const o=q(p0,l0),r=q(lat*D,lon*D);return[r[0],r[1]-o[1]];}
for(const [k,[la,lo]] of Object.entries({hakozaki:[35.6838,139.7870],ohashi:[35.6516,139.6878]})){const kx=D*a*Math.cos(la*D),kz=D*a;const o=tm(la,lo),ex=tm(la,lo+500/kx),ez=tm(la-500/kz,lo);const M=[(ex[0]-o[0])/500,(ez[0]-o[0])/500,(ex[1]-o[1])/500,(ez[1]-o[1])/500],d=M[0]*M[3]-M[1]*M[2];out[k]={E0:o[0],N0:o[1],inv:[M[3]/d,-M[1]/d,-M[2]/d,M[0]/d]};}
fs.writeFileSync(process.env.SURVEY_WORK+'/lp/affine.json',JSON.stringify(out));console.log(JSON.stringify(out));
