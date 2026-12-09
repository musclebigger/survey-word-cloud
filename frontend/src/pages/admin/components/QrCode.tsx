import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

function encode(value: string) {
  const code = qrcode(0, 'M');
  code.addData(value);
  code.make();
  return code;
}

export function QrCode({ value, size = 6, className }: { value: string; size?: number; className?: string }) {
  const src = useMemo(() => encode(value).createDataURL(size, size * 2), [value, size]);
  return <img className={'qr ' + (className ?? '')} src={src} alt={'QR code for ' + value} />;
}

export function downloadQr(value: string, filename: string) {
  const link = document.createElement('a');
  link.href = encode(value).createDataURL(16, 32);
  link.download = filename;
  link.click();
}
