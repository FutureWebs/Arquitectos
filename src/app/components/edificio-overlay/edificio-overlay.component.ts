import {
  Component,
  Input,
  Output,
  EventEmitter,
  ElementRef,
  ViewChild,
  SimpleChanges,
  signal,
  inject, computed
} from '@angular/core';
import {Apartment, Floor} from '../../models/building.models';
import {MatIconModule} from '@angular/material/icon';
import {DomSanitizer, SafeResourceUrl} from '@angular/platform-browser';
import {ThemeService} from '../../services/theme.service';

@Component({
  selector: 'app-edificio-overlay',
  standalone: true,
  imports: [MatIconModule],
  templateUrl: './edificio-overlay.component.html',
  styleUrls: ['./edificio-overlay.component.css']
})
export class EdificioOverlay {
  private themeService = inject(ThemeService);

  @Input({ required: true }) floorData!: Floor;
  @Input({ required: true }) listaPisos: Floor[] = [];
  @Input() isVisible = false;
  @Input() isFullscreen = false;
  /** Durante la intro de entrada (T2 → T) los botones de piso están inactivos */
  @Input() seleccionBloqueada = false;

  @Output() backPressed = new EventEmitter<void>();
  @Output() toggleFullscreen = new EventEmitter<void>();
  @Output() apartmentSelected = new EventEmitter<Apartment>();
  @Output() floorChanged = new EventEmitter<Floor>();

  @ViewChild('overlayContainer') overlayContainer!: ElementRef<HTMLDivElement>;

  isFloorFlashing = signal<boolean>(false);
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['floorData']) {
      const prev: Floor | undefined = changes['floorData'].previousValue;
      const curr: Floor | undefined = changes['floorData'].currentValue;
      this.floorDataSignal.set(curr ?? null);
      this.calcularZonaCentro(curr);

      if (curr && prev && prev.nivel !== curr.nivel && this.isVisible) {
        this.triggerFloorFlash();
      }
    }

    if ((changes['isVisible'] && this.isVisible) || (changes['floorData'] && this.isVisible)) {
      this.centerScrollToMiddle();
    }
  }

  private triggerFloorFlash() {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
    this.isFloorFlashing.set(false);

    requestAnimationFrame(() => {
      this.isFloorFlashing.set(true);
      this.flashTimer = setTimeout(() => {
        this.isFloorFlashing.set(false);
        this.flashTimer = null;
      }, 150);
    });
  }

  ngOnDestroy() {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
  }

  get pisosInvertidosSinPrimero() {

    return this.listaPisos.slice().reverse().slice(1);
  }

  /** Icono360 en el medio de la zona (E/PB/T): abre directo el recorrido del piso. */
  recorridoAbierto = false;
  planta3DSegura: SafeResourceUrl | null = null;
  private sanitizer = inject(DomSanitizer);

  /** Centro de la zona cliqueable en % del lienzo 1920×1080 (para el icono360). */
  zonaCentroXPct = 50;
  zonaCentroYPct = 50;

  abrirRecorrido360() {
    const url = this.floorData.planta3D;
    if (!url) return;
    this.planta3DSegura = this.sanitizer.bypassSecurityTrustResourceUrl(url);
    this.recorridoAbierto = true;
  }

  cerrarRecorrido360() {
    this.recorridoAbierto = false;
  }

  /** Centro del bbox de `zonaSvg.d` (coords de imagen 1920×1080) en %. */
  private calcularZonaCentro(piso: Floor | undefined) {
    const d = piso?.zonaSvg?.d;
    if (!d) {
      this.zonaCentroXPct = 50;
      this.zonaCentroYPct = 50;
      return;
    }
    const toks = d.match(/[MLHVZ]|-?\d*\.?\d+/gi) ?? [];
    let cmd = '', x = 0, y = 0, i = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const marcar = (px: number, py: number) => {
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    };
    while (i < toks.length) {
      if (/[MLHVZ]/i.test(toks[i])) {
        cmd = toks[i].toUpperCase(); i++;
        if (cmd === 'Z') continue;
      }
      if (cmd === 'M' || cmd === 'L') {
        x = parseFloat(toks[i]); y = parseFloat(toks[i + 1]); i += 2; marcar(x, y);
      } else if (cmd === 'H') {
        x = parseFloat(toks[i]); i++; marcar(x, y);
      } else if (cmd === 'V') {
        y = parseFloat(toks[i]); i++; marcar(x, y);
      } else {
        i++;
      }
    }
    if (!isFinite(minX)) {
      this.zonaCentroXPct = 50;
      this.zonaCentroYPct = 50;
      return;
    }
    this.zonaCentroXPct = ((minX + maxX) / 2 / 1920) * 100;
    this.zonaCentroYPct = ((minY + maxY) / 2 / 1080) * 100;
  }

  deptoNumero(apto: Apartment): string {
    return apto.id.split('-Apto-')[1] || apto.id;
  }


  centerScrollToMiddle() {
    if (window.innerWidth < 1024) {
      // Usamos un pequeño delay y requestAnimationFrame para asegurar que Angular ya renderizó el DOM
      setTimeout(() => {
        requestAnimationFrame(() => {
          if (this.overlayContainer) {
            const container = this.overlayContainer.nativeElement;
            const scrollLeft = (container.scrollWidth - container.clientWidth) / 2;
            container.scrollLeft = scrollLeft;
          }
        });
      }, 60);
    }
  }

  private floorDataSignal = signal<Floor | null>(null);
  planoFondoSrc = computed(() => {
    const floor = this.floorDataSignal() ?? this.floorData;
    const raw = floor?.planoFondoSvg ?? '';
    const baseName = this.extraerNombreBase(raw); // "Piso_17"
    if (!baseName) return raw;

    const isDark = this.themeService.currentTheme() === 'dark';
    return isDark
      ? `fotos/Satelital/plantasNoche/${baseName}.jpg`
      : `fotos/Satelital/plantasDia/${baseName}.jpg`;
  });

  private extraerNombreBase(ruta: string): string {
    const sinQuery = ruta.split('?')[0];
    const ultimoSlash = sinQuery.lastIndexOf('/');
    const archivo = ultimoSlash >= 0 ? sinQuery.slice(ultimoSlash + 1) : sinQuery;
    const ultimoPunto = archivo.lastIndexOf('.');
    return ultimoPunto > 0 ? archivo.slice(0, ultimoPunto) : archivo;
  }

}

