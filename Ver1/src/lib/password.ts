import { uid } from "./types";

/** Sample project-manager password. Hashed, never stored in clear text. */
export const DEMO_PASSWORD = "loc-demo";
export const DEMO_PASSWORD_SALT = "loctech";
export const DEMO_PASSWORD_HASH =
  "f60d52f292abf69041ae79d22b5b261a553703dd8679cdcc4b087f2f5888b491";

export async function hashPassword(password: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}\n${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function passwordMatches(
  password: string,
  salt: string,
  expectedHash: string,
) {
  const hash = await hashPassword(password, salt);
  return hash === expectedHash;
}

export function newPasswordSalt() {
  return uid("salt");
}
