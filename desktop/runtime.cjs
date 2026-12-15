const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');

async function printReceipt(contents, warn) {
  try {
    const printers=await contents.getPrintersAsync();
    if (!printers.length) throw Error('No printers installed');
    await new Promise((resolve,reject)=>contents.print({printBackground:true},
      (ok,message)=>ok ? resolve() : reject(Error(message || 'Print cancelled'))));
    return true;
  } catch {
    warn('Print did not complete. Check the printer and Windows queue, then reprint the existing bill. Do not collect payment again.');
    return false;
  }
}

async function verifyInstaller(file, expected, signer) {
  if (![expected,signer].every(v=>typeof v==='string' && /^[a-f0-9]{64}$/i.test(v)))
    throw Error('Missing release or certificate digest');
  const digest=createHash('sha256');
  for await (const block of createReadStream(file)) digest.update(block);
  if (digest.digest('hex')!==expected.toLowerCase()) throw Error('Unexpected installer digest');
  const script = [
    '$ErrorActionPreference="Stop"',
    '$sig=Get-AuthenticodeSignature -LiteralPath $env:PLAYLEDGER_INSTALLER',
    'if ($sig.Status -ne "Valid") {exit 1}',
    '$sha=[System.Security.Cryptography.SHA256]::Create()',
    '[BitConverter]::ToString($sha.ComputeHash($sig.SignerCertificate.RawData)).Replace("-","")'
  ].join(';');
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const {stdout}=await promisify(execFile)(exe,['-NoProfile','-NonInteractive','-Command',script],
    {windowsHide:true,timeout:30000,env:{...process.env,PLAYLEDGER_INSTALLER:file}});
  if(stdout.trim().toLowerCase()!==signer.toLowerCase()) throw Error('Unexpected publisher');
}

// Only the newest unpaused assignment may be installed. A rollback is an
// explicit assignment of a previous signed version on the same channel.
function updates(updater,config,current,pending,prompt,warning) {
  let assignment, busy=false, offered='';
  const feed=new URL(config.updates);
  if (feed.protocol!=='https:') throw Error('HTTPS update feed required');
  updater.autoInstallOnAppQuit=false;
  updater.autoDownload=false;
  updater.allowDowngrade=true;
  updater.setFeedURL({provider:'generic',url:feed.href});
  updater.on('error',()=>warning('Update check failed'));
  return async release=>{
    assignment=release;
    if (!release || busy || pending() || release.checksumSha256===offered) return;
    const target=release.version.replace(/^v/,'');
    if(target===current || !/^\d+\.\d+\.\d+$/.test(target)) return;
    busy=true;
    try {
      const check=await updater.checkForUpdates();
      if (check?.updateInfo.version!==target) return;
      const [file]=await updater.downloadUpdate();
      const stillValid=()=>assignment?.checksumSha256===release.checksumSha256 &&
        assignment.version===release.version && !pending();
      await verifyInstaller(file,release.checksumSha256,config.signerSha256);
      if (!stillValid()) return;
      offered=release.checksumSha256;
      if (await prompt(target) && stillValid()) {
        await verifyInstaller(file,release.checksumSha256,config.signerSha256);
        if(stillValid()) updater.quitAndInstall();
      }
    } catch {warning('Update unavailable or could not be verified. Keeping the current version.');}
    finally {busy=false;}
  };
}
module.exports={printReceipt,verifyInstaller,updates};
