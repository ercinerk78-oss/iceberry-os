import type { Permission } from "@/lib/permissions";

export const SESSION_COOKIE="iceberry_session";export type SessionPayload={userId:string;role:string;permissions?:Permission[];credentialTag?:string;sessionVersion?:number;exp:number};
const bytes=(s:string)=>new TextEncoder().encode(s);const b64=(data:ArrayBuffer|Uint8Array)=>{const a=data instanceof Uint8Array?data:new Uint8Array(data);let s="";for(const b of a)s+=String.fromCharCode(b);return btoa(s).replaceAll("+","-").replaceAll("/","_").replaceAll("=","")};
const unb64=(s:string)=>{const value=s.replaceAll("-","+").replaceAll("_","/");const raw=atob(value+"=".repeat((4-value.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0))};
async function sign(value:string,secret:string){if(!secret.trim())throw new Error("Session secret is required");const key=await crypto.subtle.importKey("raw",bytes(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return b64(await crypto.subtle.sign("HMAC",key,bytes(value)))}
export async function createSessionToken(payload:SessionPayload,secret:string){const body=b64(bytes(JSON.stringify(payload)));return`${body}.${await sign(body,secret)}`}
export async function verifySessionToken(token: string | undefined, secret: string): Promise<SessionPayload | null> {
  try {
    if (!token || token.length > 8192 || !secret.trim()) return null;
    const parts = token.split(".");
    if (parts.length !== 2 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
    const [body, signature] = parts;
    const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", key, unb64(signature), bytes(body))) return null;
    const payload: unknown = JSON.parse(new TextDecoder().decode(unb64(body)));
    if (!payload || typeof payload !== "object") return null;
    const candidate = payload as SessionPayload;
    if (typeof candidate.userId !== "string" || !candidate.userId
      || (candidate.sessionVersion !== undefined && (!Number.isSafeInteger(candidate.sessionVersion) || candidate.sessionVersion < 0))
      || (candidate.credentialTag !== undefined && (typeof candidate.credentialTag !== "string" || !/^[a-f0-9]{64}$/.test(candidate.credentialTag)))
      || typeof candidate.role !== "string" || !candidate.role
      || typeof candidate.exp !== "number" || !Number.isFinite(candidate.exp) || candidate.exp <= Date.now()
      || (candidate.permissions !== undefined && (!Array.isArray(candidate.permissions)
        || candidate.permissions.some((permission) => typeof permission !== "string")))) return null;
    return candidate;
  } catch {
    return null;
  }
}

