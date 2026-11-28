/**
 * One-time devnet setup (pnpm setup:devnet). Creates isolated test keypairs under
 * .secrets/devnet (gitignored, never overwritten), funds the buyer with devnet SOL,
 * and, unless --mint is given, creates a valueless 6-decimal test token with the
 * buyer as mint authority. It then provisions recipient token accounts.
 * Devnet only: the RPC genesis hash is checked first.
 */
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { address, createKeyPairSignerFromPrivateKeyBytes, getAddressEncoder, lamports, type KeyPairSigner } from '@solana/kit';
import { getCreateAccountInstruction } from '@solana-program/system';
import {
  getCreateAssociatedTokenIdempotentInstructionAsync, getInitializeMintInstruction, getMintSize, getMintToInstruction, TOKEN_PROGRAM_ADDRESS,
} from '@solana-program/token';
import { assertDevnet, associatedTokenAddress, createDevnetRpc, loadKeypairSigner } from '../devnet.js';
import { sendAndWait } from './send.js';

const root = resolve(import.meta.dirname, '../../../..');
const dir = join(root, '.secrets', 'devnet');
const rpc = createDevnetRpc(process.env.SOLANA_RPC_URL);
const mintArg = process.argv.indexOf('--mint');
const existingMint = mintArg > 0 ? process.argv[mintArg + 1] : undefined;

async function exists(path: string) {
  return access(path).then(() => true, () => false);
}

async function keypair(name: string): Promise<KeyPairSigner> {
  const path = join(dir, `${name}.json`);
  if (await exists(path)) return loadKeypairSigner(path);
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const signer = await createKeyPairSignerFromPrivateKeyBytes(seed);
  const bytes = [...seed, ...getAddressEncoder().encode(signer.address)];
  await writeFile(path, JSON.stringify(bytes), { mode: 0o600, flag: 'wx' });
  return signer;
}

await assertDevnet(rpc);
await mkdir(dir, { recursive: true, mode: 0o700 });
const buyer = await keypair('buyer');
const scout = await keypair('scout');
const echo = await keypair('echo');
console.log(`buyer ${buyer.address}\nscout ${scout.address}\necho  ${echo.address}`);

const { value: balance } = await rpc.getBalance(buyer.address, { commitment: 'confirmed' }).send();
if (balance < 200_000_000n) {
  try {
    const sig = await rpc.requestAirdrop(buyer.address, lamports(1_000_000_000n)).send();
    console.log(`airdrop requested ${sig}; waiting...`);
    for (let i = 0; i < 30; i += 1) {
      const { value } = await rpc.getBalance(buyer.address, { commitment: 'confirmed' }).send();
      if (value >= 200_000_000n) break;
      await new Promise((r) => setTimeout(r, 2000));
    }
  } catch (error) {
    console.error(`Airdrop failed (${error instanceof Error ? error.message : error}). Fund ${buyer.address} with devnet SOL at https://faucet.solana.com and rerun.`);
    process.exit(2);
  }
}

const statePath = join(dir, 'addresses.json');
const state = (await exists(statePath)) ? JSON.parse(await readFile(statePath, 'utf8')) as { mint?: string } : {};
let mint = existingMint ?? state.mint;
if (!mint) {
  const mintSigner = await keypair('test-mint');
  const space = BigInt(getMintSize());
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  await sendAndWait(rpc, buyer, [
    getCreateAccountInstruction({ payer: buyer, newAccount: mintSigner, lamports: rent, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
    getInitializeMintInstruction({ mint: mintSigner.address, decimals: 6, mintAuthority: buyer.address, freezeAuthority: null }),
  ]);
  mint = mintSigner.address;
  console.log(`created test mint ${mint} (6 decimals, no value)`);
}

const createAtas = await Promise.all([buyer, scout, echo].map((owner) =>
  getCreateAssociatedTokenIdempotentInstructionAsync({ payer: buyer, owner: owner.address, mint: address(mint!) })));
await sendAndWait(rpc, buyer, createAtas);

if (!existingMint && !state.mint) {
  const buyerAta = await associatedTokenAddress(buyer.address, mint);
  await sendAndWait(rpc, buyer, [getMintToInstruction({ mint: address(mint), token: buyerAta, mintAuthority: buyer, amount: 100_000_000n })]);
  console.log('minted 100 test tokens to the buyer');
}

await writeFile(statePath, JSON.stringify({ mint, buyer: buyer.address, scout: scout.address, echo: echo.address }, null, 2));
console.log(`\nAdd to .env:\nSOLANA_TEST_MINT=${mint}\nSOLANA_TEST_MINT_DECIMALS=6\nAGENT_BUYER_KEYPAIR_PATH=${join(dir, 'buyer.json')}\nSCOUT_PAY_TO=${scout.address}\nECHO_PAY_TO=${echo.address}`);
