'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { locationQrUrl } from '@repo/shared';

/**
 * Mekanın check-in QR kodu: mekanın girişine asılır. Uygulamadaki "QR ile check-in" ya da
 * telefonun kamerasıyla okutulunca mekan sayfası check-in formu açık olarak gelir.
 */
export function LocationQr({ id, name }: { id: string; name: string }) {
  const [png, setPng] = useState<string | null>(null);
  const [error, setError] = useState('');
  const url = locationQrUrl(id);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(url, { width: 1024, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#3E3A39', light: '#FFFFFF' } })
      .then((data) => {
        if (!cancelled) setPng(data);
      })
      .catch((e: Error) => {
        if (!cancelled) setError('QR kodu oluşturulamadı: ' + e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <h2>Check-in QR kodu</h2>
      <p className="muted">
        Yazdırıp mekanın girişine as. Ziyaretçiler uygulamadaki &quot;QR ile check-in&quot; ile okutunca bu mekanın
        check-in formu açılır.
      </p>
      {error ? <p className="notice error">{error}</p> : null}
      {png ? (
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Veri adresli PNG; next/image'in optimizasyonuna gerek yok. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={png} alt={`${name} check-in QR kodu`} width={180} height={180} style={{ borderRadius: 12 }} />
          <div style={{ display: 'grid', gap: 8 }}>
            <a className="btn" href={png} download={`${id}-qr.png`}>
              PNG indir
            </a>
            <span className="muted mono" style={{ fontSize: 12 }}>{url}</span>
          </div>
        </div>
      ) : !error ? (
        <p className="muted">Hazırlanıyor…</p>
      ) : null}
    </section>
  );
}
