// Publicação no Cloudflare com tentativas e caminho alternativo.
// A API do Cloudflare às vezes devolve "unknown error [code: 10013]" ao ativar a versão;
// aqui tentamos o `wrangler deploy` algumas vezes e, se continuar falhando,
// publicamos pelo fluxo de versões (upload + ativação a 100%).
import { spawnSync } from 'node:child_process';

const esperar = (s) => new Promise((r) => setTimeout(r, s * 1000));
const rodar = (args) => {
  console.log(`\n$ wrangler ${args.join(' ')}`);
  return spawnSync('npx', ['wrangler', ...args], { stdio: 'inherit' }).status === 0;
};

if (!rodar(['d1', 'migrations', 'apply', 'DB', '--remote'])) process.exit(1);

for (let i = 1; i <= 3; i++) {
  if (rodar(['deploy'])) process.exit(0);
  console.log(`\nPublicação falhou (tentativa ${i}/3).`);
  if (i < 3) await esperar(20 * i);
}

console.log('\nUsando o caminho alternativo: envio de versão + ativação.');
const tag = `v${Date.now()}`;
if (rodar(['versions', 'upload', '--tag', tag, '--message', 'Publicação automática'])) {
  for (let i = 1; i <= 3; i++) {
    if (rodar(['versions', 'deploy', '--version-tag', `${tag}@100`, '--yes', '--message', 'Publicação automática'])) process.exit(0);
    if (i < 3) await esperar(20 * i);
  }
}
console.error('\nNão foi possível publicar. A versão anterior continua no ar.');
process.exit(1);
