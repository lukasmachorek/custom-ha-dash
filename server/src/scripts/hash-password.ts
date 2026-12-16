import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { hashPassword } from '../auth/crypto.js';

async function readPasswordFromPrompt(): Promise<string> {
  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question('Zadej heslo nebo PIN pro Home Dashboard: ');
    return answer.trim();
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const argPassword = process.argv[2];
  const password = argPassword !== undefined ? argPassword : await readPasswordFromPrompt();

  if (!password || password.length === 0) {
    console.error('Chyba: Heslo nesmí být prázdné.');
    process.exitCode = 1;
    return;
  }

  const hashed = await hashPassword(password);
  console.log(`AUTH_HASH=${hashed}`);
}

main().catch((err) => {
  console.error('Nepodařilo se vygenerovat hash hesla:', err);
  process.exitCode = 1;
});
