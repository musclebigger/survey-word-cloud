import { useRef, useState } from 'react';
import { absolute, urls } from '../../../lib/urls';
import { downloadQr, QrCode } from './QrCode';

/** The board's own participant link and QR code. */
export function InvitePanel({ boardId, title }: { boardId: string; title: string }) {
  const url = absolute(urls.join(boardId));
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const localOnly = /^(127\.|localhost$)/.test(location.hostname);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote('Link copied.');
    } catch {
      input.current?.select();
      setNote('Press Ctrl+C to copy the selected link.');
    }
  }

  return (
    <section className="controls">
      <h2>Participant QR</h2>
      <QrCode value={url} className="qr-large" />
      <label htmlFor="join-url">Participant link</label>
      <input id="join-url" ref={input} readOnly value={url} />
      <div className="button-row">
        <button className="outline" onClick={copy}>Copy link</button>
        <button className="outline" onClick={() => downloadQr(url, `qr-${title.replace(/[^\w-]+/g, '-').slice(0, 40) || boardId.slice(0, 8)}.gif`)}>Download QR</button>
      </div>
      <a className="small-link" href={url} target="_blank" rel="noopener">Open participant page ↗</a>
      {localOnly && <p>This link uses {location.hostname}, which phones cannot reach. Open the console through your LAN IP or domain for a scannable QR.</p>}
      {note && <p role="status">{note}</p>}
    </section>
  );
}
