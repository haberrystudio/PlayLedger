const apps = ['main', 'worker'].map((entry) => ({
  name: entry === 'main' ? 'playledger-api' : 'playledger-worker',
  script: './dist/' + entry + '.js',
  cwd: __dirname,
  instances: 1,
  exec_mode: 'fork',
  autorestart: true,
  restart_delay: 3000,
  kill_timeout: 12000,
  node_args: '--max-old-space-size=' + (entry === 'main' ? 192 : 96),
  env: { NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '4000' },
}));
module.exports = { apps };
