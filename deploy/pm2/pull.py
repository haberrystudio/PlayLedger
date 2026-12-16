#!/usr/bin/python3
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import tempfile
import zipfile

repo = 'haberrystudio/PlayLedger'
api = 'https://api.github.com/repos/' + repo + '/actions/'
root = Path('/opt/playledger')
current = root / 'current'
token = Path('/etc/playledger/github-token').read_text().strip()
unit = 'playledger.service'

def fetch(path, output=None):
    # curl strips Authorization on cross-host redirects. Keep the token off argv.
    cmd = ['curl', '-fsSL', '--proto', '=https', '--max-time', '300',
           '--retry', '2', '-H', '@-', api + path]
    if output:
        cmd += ['-o', str(output)]
    data = sp.check_output(cmd, input=('Authorization: Bearer ' + token + '\n').encode())
    if not output:
        return json.loads(data)

def point(target):
    link = root / '.next'
    link.unlink(missing_ok=True)
    link.symlink_to(target)
    link.replace(current)

def main():
    runs = fetch('workflows/playledger-pm2.yml/runs?branch=master&event=push&per_page=1')['workflow_runs']
    if not runs or runs[0]['conclusion'] != 'success':
        return
    run = runs[0]
    sha = run['head_sha']
    if (run['head_branch'] != 'master' or run['event'] != 'push' or
        run['head_repository']['full_name'].lower() != repo.lower() or
        not re.fullmatch('[a-f0-9]{40}', sha)):
        raise RuntimeError('Unexpected release source')
    dest = root / sha
    previous = current.resolve() if current.is_symlink() else None
    failed = root / 'failed'
    key = str(run['id']) + '-' + str(run['run_attempt'])
    if dest == previous or (failed.exists() and failed.read_text() == key):
        return
    artifacts = fetch('runs/%s/artifacts' % run['id'])['artifacts']
    artifact, = [a for a in artifacts if a['name'] == 'playledger-' + sha and not a['expired']]
    if shutil.disk_usage(root).free < 900 * 1024 * 1024:
        raise RuntimeError('Less than 900 MiB free')
    for path in root.iterdir():
        if re.fullmatch('[a-f0-9]{40}', path.name) and path != previous:
            shutil.rmtree(path)
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        archive = Path(tmp) / 'release.zip'
        fetch('artifacts/%s/zip' % artifact['id'], archive)
        digest = hashlib.sha256()
        with archive.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(chunk)
        if artifact.get('digest') != 'sha256:' + digest.hexdigest():
            raise RuntimeError('GitHub artifact checksum mismatch')
        dest.mkdir(mode=0o755)
        shutil.chown(dest, user='playledger')
        with zipfile.ZipFile(archive) as z, z.open('backend.tar.gz') as content:
            # Extract without root privileges, streaming to limit RAM usage.
            with sp.Popen(['runuser','-u','playledger','--','tar','-xzf','-','-C',str(dest)], stdin=sp.PIPE) as p:
                with p.stdin:
                    shutil.copyfileobj(content, p.stdin)
                if p.wait():
                    raise RuntimeError('Release extraction failed')
    point(dest)
    try:
        sp.run(['systemctl','restart',unit], check=True)
        sp.run(['runuser','-u','playledger','--','env','PM2_HOME=/var/lib/playledger/.pm2',
                'PATH=' + str(dest / 'bin') + ':/usr/bin:/bin','bash','verify.sh'],
               cwd=dest, check=True, timeout=190)
        sp.run(['systemctl','is-active','--quiet',unit],check=True)
    except Exception:
        failed.write_text(key)
        if previous:
            point(previous)
            sp.run(['systemctl','restart',unit], check=True)
        else:
            current.unlink()
            sp.run(['systemctl','stop',unit], check=True)
        raise
    failed.unlink(missing_ok=True)
    print('Deployed ' + sha)

if __name__ == '__main__':
    main()
