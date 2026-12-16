export type R2Target = {
  endpoint: string;
  bucket: string;
  region: string;
  credentials: { accessKeyId: string; secretAccessKey: string };
};
export function r2TargetFromEnv(env?: NodeJS.ProcessEnv): R2Target;
export function downloadR2Object(target: R2Target, key: string): Promise<Buffer>;
export function listR2Keys(target: R2Target, prefix: string): Promise<string[]>;
