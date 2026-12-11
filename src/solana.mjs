import { createPublicKey, verify } from "node:crypto";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const INDEX = new Map([...ALPHABET].map((char, i) => [char, i]));
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function base58Decode(value) {
  if (typeof value !== "string" || !value) throw new Error("Invalid base58 value");
  let bytes = [0];
  for (const char of value) {
    const digit = INDEX.get(char);
    if (digit === undefined) throw new Error("Invalid base58 character");
    let carry = digit;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let leadingZeros = 0;
  while (leadingZeros < value.length && value[leadingZeros] === "1") leadingZeros++;
  return Buffer.from([...Array(leadingZeros).fill(0), ...bytes.reverse()]);
}

export function isSolanaAddress(value) {
  try {
    return base58Decode(value).length === 32;
  } catch {
    return false;
  }
}

export function verifyWalletSignature({ address, message, signature }) {
  const publicKeyBytes = base58Decode(address);
  if (publicKeyBytes.length !== 32) throw new Error("Wallet address must decode to 32 bytes");
  const der = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), publicKeyBytes]);
  const key = createPublicKey({ key: der, format: "der", type: "spki" });
  const signatureBytes = Buffer.from(signature, "base64");
  return verify(null, Buffer.from(message, "utf8"), key, signatureBytes);
}

export async function solanaRpc(rpcUrl, method, params, fetchImpl = fetch) {
  const response = await fetchImpl(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error) throw new Error(body.error?.message || `Solana RPC HTTP ${response.status}`);
  return body.result;
}

export function parseTokenAccounts(result, programId) {
  return (result?.value ?? [])
    .map((entry) => {
      const info = entry.account?.data?.parsed?.info;
      if (!info) return null;
      return {
        account: entry.pubkey,
        mint: info.mint,
        owner: info.owner,
        amount: info.tokenAmount?.uiAmountString ?? info.tokenAmount?.uiAmount ?? "0",
        decimals: info.tokenAmount?.decimals ?? null,
        programId,
      };
    })
    .filter((item) => item && Number(item.amount) > 0)
    .sort((a, b) => Number(b.amount) - Number(a.amount));
}

export async function walletSnapshot(rpcUrl, address, fetchImpl = fetch) {
  if (!isSolanaAddress(address)) throw new Error("Invalid Solana wallet address");
  const [balance, classic, token2022] = await Promise.allSettled([
    solanaRpc(rpcUrl, "getBalance", [address], fetchImpl),
    solanaRpc(rpcUrl, "getTokenAccountsByOwner", [address, { programId: TOKEN_PROGRAM_ID }, { encoding: "jsonParsed" }], fetchImpl),
    solanaRpc(rpcUrl, "getTokenAccountsByOwner", [address, { programId: TOKEN_2022_PROGRAM_ID }, { encoding: "jsonParsed" }], fetchImpl),
  ]);
  if (balance.status === "rejected") throw balance.reason;
  const errors = [classic, token2022].filter((r) => r.status === "rejected").map((r) => r.reason.message);
  return {
    address,
    sol: (balance.value?.value ?? 0) / 1_000_000_000,
    slot: balance.value?.context?.slot ?? null,
    tokens: [
      ...(classic.status === "fulfilled" ? parseTokenAccounts(classic.value, TOKEN_PROGRAM_ID) : []),
      ...(token2022.status === "fulfilled" ? parseTokenAccounts(token2022.value, TOKEN_2022_PROGRAM_ID) : []),
    ],
    errors,
  };
}
