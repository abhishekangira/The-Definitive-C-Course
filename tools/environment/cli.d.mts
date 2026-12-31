export function selectBackend(capabilities: {
  hostReady: boolean;
  /** Why the host probe (doctor.sh --versions) failed; named in the error when nothing is usable. */
  hostError?: string;
  folderReady?: boolean;
  folderError?: string;
  dockerReady: boolean;
  dockerCli?: 'missing' | 'found';
  dockerError?: string;
  canInstall: boolean;
  forceContainer: boolean;
  forceHost: boolean;
  forceFolder?: boolean;
}): 'host' | 'container' | 'folder';
export function dockerConfigProxies(configDir?: string): { httpProxy?: string; httpsProxy?: string; noProxy?: string };
export function proxyArgs(
  environment: Record<string, string | undefined>,
  flag: '-e' | '--build-arg',
  configured?: { httpProxy?: string; httpsProxy?: string; noProxy?: string },
): string[];
export function readStatus(file?: string): Record<string, string>;
export const lockHash: string;
export const image: string;
export const folder: string;
export function bwrapArgs(rootfs: string, scratch: string, options?: {
  gitDir?: string; ca?: string; environment?: Record<string, string | undefined>; exists?: (file: string) => boolean;
}): string[];
