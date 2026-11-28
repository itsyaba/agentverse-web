import { readFile } from 'node:fs/promises';
import {
  address, createKeyPairSignerFromBytes, createSolanaRpc, type Address, type KeyPairSigner, type Rpc, type SolanaRpcApi,
} from '@solana/kit';
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token';

/** The only network AgentVerse may settle on. */
export const DEVNET_GENESIS_HASH = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
export const DEVNET_CAIP2 = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
export const DEFAULT_DEVNET_RPC = 'https://api.devnet.solana.com';

export type DevnetRpc = Rpc<SolanaRpcApi>;

export function createDevnetRpc(url = DEFAULT_DEVNET_RPC): DevnetRpc {
  const parsed = new URL(url);
  if (/mainnet/i.test(parsed.hostname)) throw new Error('Refusing a mainnet RPC URL');
  return createSolanaRpc(url);
}

/** Fail closed unless the RPC really is devnet. */
export async function assertDevnet(rpc: DevnetRpc): Promise<void> {
  const genesis = await rpc.getGenesisHash().send();
  if (genesis !== DEVNET_GENESIS_HASH) throw new Error(`RPC is not Solana devnet (genesis ${genesis})`);
}

/** Loads a solana-keygen JSON keypair (64-byte array). Server-only; never logged or returned. */
export async function loadKeypairSigner(path: string): Promise<KeyPairSigner> {
  const bytes = JSON.parse(await readFile(path, 'utf8')) as unknown;
  if (!Array.isArray(bytes) || bytes.length !== 64 || !bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte < 256)) {
    throw new Error(`Invalid keypair file at ${path}`);
  }
  return createKeyPairSignerFromBytes(new Uint8Array(bytes));
}

export async function associatedTokenAddress(owner: string, mint: string): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner: address(owner), mint: address(mint), tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return ata;
}

export const explorerTxUrl = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
