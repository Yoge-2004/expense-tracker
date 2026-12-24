import { isTrustedGitHubUpdateUrl, releaseInfoFromGitHub, downloadUpdateApk } from '../services/appUpdate';
import { resolveAvatarUrl, checkServerHealth, fetchSystemArchitecture } from '../services/api';

describe('Mobile security, URL validation, and timer cleanup', () => {
  describe('isTrustedGitHubUpdateUrl', () => {
    it('allows official HTTPS GitHub and githubusercontent release URLs', () => {
      expect(isTrustedGitHubUpdateUrl('https://github.com/Yoge-2004/expense-tracker/releases/tag/v1.3.0')).toBe(true);
      expect(isTrustedGitHubUpdateUrl('https://objects.githubusercontent.com/github-production-release-asset/app.apk')).toBe(true);
      expect(isTrustedGitHubUpdateUrl('https://release-assets.githubusercontent.com/app.apk')).toBe(true);
    });

    it('blocks HTTP, spoofed subdomains, embedded credentials, and dangerous schemes', () => {
      const unsafe = [
        null,
        undefined,
        '',
        'http://github.com/Yoge-2004/expense-tracker/releases/download/v1/app.apk',
        'https://github.com.evil.com/app.apk',
        'https://evil-github.com/app.apk',
        'https://user:pass@github.com/app.apk',
        'intent://scan/#Intent;scheme=zxing;end',
        'javascript:alert(1)',
        'file:///sdcard/Download/evil.apk',
      ];
      for (const u of unsafe) {
        expect(isTrustedGitHubUpdateUrl(u)).toBe(false);
      }
    });

    it('sanitizes untrusted release URLs in releaseInfoFromGitHub and rejects untrusted APK downloads', async () => {
      const info = releaseInfoFromGitHub(
        {
          tag_name: 'v9.9.9',
          html_url: 'javascript:alert(1)',
          assets: [{ name: 'evil.apk', browser_download_url: 'https://evil.example/evil.apk', size: 12345 }],
        },
        '1.3.0'
      );
      expect(info.releaseUrl).toBe('https://github.com/Yoge-2004/expense-tracker/releases');
      expect(info.apkDownloadUrl).toBeNull();

      await expect(downloadUpdateApk('https://evil.example/evil.apk')).rejects.toThrow(/untrusted APK download URL/i);
    });
  });

  describe('resolveAvatarUrl', () => {
    it('allows HTTPS, loopback HTTP, safe raster base64 data URIs, and relative backend paths', () => {
      expect(resolveAvatarUrl('https://cdn.example.com/avatar.png')).toBe('https://cdn.example.com/avatar.png');
      expect(resolveAvatarUrl('http://localhost:8080/avatar.png')).toBe('http://localhost:8080/avatar.png');
      expect(resolveAvatarUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
      expect(resolveAvatarUrl('/api/users/3/avatar')).toMatch(/\/api\/users\/3\/avatar$/);
    });

    it('blocks XSS data URIs, javascript/file schemes, protocol-relative URLs, and remote HTTP', () => {
      expect(resolveAvatarUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
      expect(resolveAvatarUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
      expect(resolveAvatarUrl('javascript:alert(1)')).toBeNull();
      expect(resolveAvatarUrl('file:///etc/passwd')).toBeNull();
      expect(resolveAvatarUrl('//evil.com/avatar.png')).toBeNull();
      expect(resolveAvatarUrl('http://evil.com/avatar.png')).toBeNull();
    });
  });

  describe('health probe timer cleanup on rejection', () => {
    it('returns safe fallback without hanging timers when fetch rejects', async () => {
      const origFetch = global.fetch;
      const clearSpy = jest.spyOn(global, 'clearTimeout');
      global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
      try {
        expect(await checkServerHealth()).toBe(false);
        const spec = await fetchSystemArchitecture();
        expect(spec.springBootVersion).toBeTruthy();
        expect(clearSpy).toHaveBeenCalledTimes(2);
      } finally {
        global.fetch = origFetch;
        clearSpy.mockRestore();
      }
    });
  });
});
