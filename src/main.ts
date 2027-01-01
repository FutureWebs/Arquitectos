import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

/**
 * Opción A de protección de medios (fotos y videos).
 *
 * Corta las vías fáciles de descarga SOLO cuando el clic cae sobre un medio:
 *  - contextmenu → no aparece "Guardar imagen como…" / "Copiar imagen"
 *  - dragstart   → no se puede arrastrar la imagen al escritorio
 *
 * Alcance deliberado: únicamente <img>, <picture> y <video> (vía closest),
 * por lo que NO se toca el resto de la página (links, texto, click derecho
 * normal, inspección) ni se agregan estilos que puedan romper interacciones
 * en mobile. Se registra en fase de captura para que ningún handler interno
 * con stopPropagation lo esquive.
 */
function bloquearDescargaMedios(): void {
  const medioBajoPuntero = (target: EventTarget | null): boolean => {
    const el = target instanceof Element
      ? target
      : target instanceof Node ? target.parentElement : null;
    return !!el?.closest('img, picture, video');
  };

  document.addEventListener(
    'contextmenu',
    (e) => {
      if (medioBajoPuntero(e.target)) e.preventDefault();
    },
    true
  );

  document.addEventListener(
    'dragstart',
    (e) => {
      if (medioBajoPuntero(e.target)) e.preventDefault();
    },
    true
  );
}

bloquearDescargaMedios();

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
