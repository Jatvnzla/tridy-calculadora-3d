import { Image as ImageIcon } from 'lucide-react';
import { safeExternalUrl } from '../lib/browser.js';

/**
 * Miniatura de un modelo con respaldo visual. La imagen externa se oculta si
 * falla y queda el icono, de modo que la ficha nunca se ve rota.
 */
export default function ModelThumb({ src = '', alt = '', className = '' }) {
  const safeSrc = safeExternalUrl(src);
  return (
    <span className={`model-thumb-frame ${className}`.trim()}>
      <ImageIcon size={20} aria-hidden="true" />
      {safeSrc ? (
        <img
          src={safeSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      ) : null}
    </span>
  );
}
