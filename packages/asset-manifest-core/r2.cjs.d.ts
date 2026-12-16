export type R2Target = {
  endpoint: string;
  bucket: string;
  region: string;
  credentials: { accessKeyId: string; secretAccessKey: string };
};
export function r2TargetFromEnv(env?: NodeJS.ProcessEnv): R2Target;
export function downloadR2Object(target: R2Target, key: string): Promise<Buffer>;
export function listR2Keys(target: R2Target, prefix: string): Promise<string[]>;
export function signedR2Request(input: {
  target: R2Target; method: 'GET'|'HEAD'|'PUT'; key: string; body?: Buffer; headers?: Record<string,string>;
}): { url: URL; method: string; headers: Record<string,string>; body: Buffer };
export function sendR2Request(request: ReturnType<typeof signedR2Request>, maxBytes?: number): Promise<{ status:number; body:Buffer }>;
