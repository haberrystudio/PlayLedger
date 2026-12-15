// Use libpq PG* environment variables with a read-only backup account and password file.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
function backup(directory, pgBin='') {
  if (!directory || !path.isAbsolute(directory) || !process.env.PGDATABASE) throw Error('Set BACKUP_DIR and PGDATABASE');
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const final=path.join(directory,'counter-'+new Date().toISOString().replaceAll(':','-')+'.dump');
  const partial=final+'.partial';
  const run=(name,args)=>execFileSync(path.join(pgBin,name+(process.platform==='win32'?'.exe':'')),args,
    {windowsHide:true,timeout:3600000,stdio:['ignore','ignore','inherit']});
  run('pg_dump',['-w','-Fc','--no-owner','--no-privileges','-f',partial]);
  fs.chmodSync(partial,0o600);
  run('pg_restore',['--list',partial]);
  const digest=crypto.createHash('sha256');
  const fd=fs.openSync(partial,'r');
  const buf=Buffer.alloc(1024*1024);
  try { let n; while((n=fs.readSync(fd,buf,0,buf.length,null))) digest.update(buf.subarray(0,n)); }
  finally {fs.closeSync(fd);}
  fs.writeFileSync(final+'.sha256',digest.digest('hex')+'  '+path.basename(final)+'\n',{mode:0o600,flag:'wx'});
  fs.renameSync(partial,final);
  return final;
}
module.exports={backup};
if (require.main===module) console.log(backup(process.env.BACKUP_DIR,process.env.PGBIN));
