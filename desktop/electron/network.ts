import os from 'os';
import type { NetworkInterfaceOption } from '@wavcam/shared';

const VIRTUAL_PATTERNS = [
  /vethernet/i,
  /wsl/i,
  /hyper-v/i,
  /virtualbox/i,
  /vmware/i,
  /loopback/i,
  /docker/i,
  /tailscale/i,
  /zerotier/i,
  /nordlynx/i,
];

function scoreInterface(name: string, address: string): number {
  if (VIRTUAL_PATTERNS.some((re) => re.test(name))) return -50;
  // Windows Mobile Hotspot default gateway IP
  if (address === '192.168.137.1' || /local area connection\*/i.test(name)) return 80;
  if (/wi-fi|wifi|wlan|wireless/i.test(name)) return 100;
  if (/ethernet/i.test(name)) return 70;
  if (address.startsWith('192.168.')) return 60;
  if (address.startsWith('10.')) return 40;
  if (address.startsWith('172.')) return 30;
  return 10;
}

export function getLocalNetworkInterfaces(): NetworkInterfaceOption[] {
  const nets = os.networkInterfaces();
  const list: Array<NetworkInterfaceOption & { score: number }> = [];

  for (const [name, entries] of Object.entries(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal) continue;
      // Ignore APIPA link-local addresses
      if (info.address.startsWith('169.254.')) continue;

      const isHotspotLikely =
        info.address === '192.168.137.1' || /local area connection\*/i.test(name);

      list.push({
        name,
        address: info.address,
        isHotspotLikely,
        score: scoreInterface(name, info.address),
      });
    }
  }

  list.sort((a, b) => b.score - a.score);

  if (list.length === 0) {
    return [{ name: 'Localhost', address: '127.0.0.1', isHotspotLikely: false }];
  }

  return list.map(({ name, address, isHotspotLikely }) => ({
    name,
    address,
    isHotspotLikely,
  }));
}
