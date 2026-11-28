/**
 * Read-only devnet readiness check (pnpm check:devnet). Never signs or sends.
 * Exits non-zero when any live-payment prerequisite is missing.
 */
import { address } from '@solana/kit';
import { TOKEN_PROGRAM_ADDRESS } from '@solana-program/token';
import { assertDevnet, associatedTokenAddress, createDevnetRpc, loadKeypairSigner } from '../devnet.js';

const env = process.env;
const rpc = createDevnetRpc(env.SOLANA_RPC_URL);
let failures = 0;
const report = (ok: boolean, label: string, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
};

try {
  await assertDevnet(rpc);
  report(true, 'RPC is Solana devnet');
} catch (error) {
  report(false, 'RPC is Solana devnet', error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const mint = env.SOLANA_TEST_MINT;
const decimals = env.SOLANA_TEST_MINT_DECIMALS === undefined ? undefined : Number(env.SOLANA_TEST_MINT_DECIMALS);
if (!mint || decimals === undefined) {
  report(false, 'SOLANA_TEST_MINT and SOLANA_TEST_MINT_DECIMALS set');
} else {
  const { value } = await rpc.getAccountInfo(address(mint), { encoding: 'jsonParsed' }).send();
  const info = (value?.data as { parsed?: { type?: string; info?: { decimals?: number } } } | undefined)?.parsed;
  report(value?.owner === TOKEN_PROGRAM_ADDRESS && info?.type === 'mint', 'mint is an SPL Token mint', mint);
  report(info?.info?.decimals === decimals, 'mint decimals match', `chain ${info?.info?.decimals}, config ${decimals}`);
}

let buyer: string | undefined;
if (!env.AGENT_BUYER_KEYPAIR_PATH) report(false, 'AGENT_BUYER_KEYPAIR_PATH set');
else {
  try {
    buyer = (await loadKeypairSigner(env.AGENT_BUYER_KEYPAIR_PATH)).address;
    const { value } = await rpc.getBalance(address(buyer), { commitment: 'confirmed' }).send();
    report(value >= 10_000_000n, 'buyer has devnet SOL for fees', `${buyer}: ${Number(value) / 1e9} SOL`);
  } catch (error) {
    report(false, 'buyer keypair loads', error instanceof Error ? error.message : String(error));
  }
}

async function tokenBalance(owner: string): Promise<bigint | null> {
  const ata = await associatedTokenAddress(owner, mint!);
  try {
    const { value } = await rpc.getTokenAccountBalance(ata, { commitment: 'confirmed' }).send();
    return BigInt(value.amount);
  } catch {
    return null;
  }
}

if (mint && buyer) {
  const balance = await tokenBalance(buyer);
  report(balance !== null && balance > 0n, 'buyer token account funded', `${balance ?? 'missing'} base units`);
}
for (const [name, owner] of [['SCOUT_PAY_TO', env.SCOUT_PAY_TO], ['ECHO_PAY_TO', env.ECHO_PAY_TO]] as const) {
  if (!owner) report(false, `${name} set`);
  else if (mint) report((await tokenBalance(owner)) !== null, `${name} token account exists`, owner);
}

if (env.X402_FACILITATOR_URL) {
  try {
    const response = await fetch(new URL('/supported', env.X402_FACILITATOR_URL), { signal: AbortSignal.timeout(10_000) });
    const body = await response.json() as { kinds?: Array<{ x402Version?: number; scheme?: string; network?: string }> };
    const kind = body.kinds?.find((k) => k.x402Version === 2 && k.scheme === 'exact' && k.network === 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1');
    report(Boolean(kind), 'facilitator supports x402 v2 exact on devnet', env.X402_FACILITATOR_URL);
  } catch (error) {
    report(false, 'facilitator /supported reachable', error instanceof Error ? error.message : String(error));
  }
} else {
  console.log('info X402_FACILITATOR_URL not set: live payments use the verified direct devnet transfer (not x402)');
}

console.log(failures ? `\n${failures} check(s) failed` : '\nDevnet payment prerequisites OK');
process.exit(failures ? 1 : 0);
