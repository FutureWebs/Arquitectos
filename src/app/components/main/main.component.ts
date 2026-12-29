import { Component, ElementRef, ViewChild, signal, computed, inject, ChangeDetectorRef, effect, HostListener, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TopBarComponent } from '../top-bar/top-bar.component';
import { EdificioOverlay } from '../edificio-overlay/edificio-overlay.component';
import { BuildingDataService } from '../../services/building-data.service';
import { Apartment, Floor } from '../../models/building.models';
import { TranslatePipe } from '@ngx-translate/core';
import { SidenavComponent } from '../sidenav/sidenav.component';
import { InfoCard } from '../info-card/info-card';
import { GalleryCarouselComponent } from '../gallery-carousel/gallery-carousel.component';
import { InfoDepto } from '../../models/info-depto';
import { MediaPreloadService } from '../../services/media-preload.service';
import {ThemeService} from '../../services/theme.service';

type AppState = 'INICIO' | 'NAVEGANDO_360' | 'ADENTRO';
type Perspectiva = 'FRENTE' | 'DERECHA' | 'IZQUIERDA' | 'DETRAS';

interface VideoStep {
  video: string;
  poster: string;
  targetState: AppState;
  targetPerspectiva: Perspectiva;
}

@Component({
  selector: 'app-main',
  standalone: true,
  imports: [CommonModule, TopBarComponent, EdificioOverlay, TranslatePipe, SidenavComponent, InfoCard, GalleryCarouselComponent],
  templateUrl: './main.component.html',
  styleUrls: ['./main.component.css']
})
export class MainComponent {
  private buildingService = inject(BuildingDataService);
  private cdr = inject(ChangeDetectorRef);
  private mediaCache = inject(MediaPreloadService);
  themeService = inject(ThemeService);
  @ViewChild('mainVideo') videoElement!: ElementRef<HTMLVideoElement>;

  private pathVideos = 'videos/';
  private pathFotos = 'fotos/';

  isSidenavOpen = signal<boolean>(false);
  estadoActual = signal<AppState>('INICIO');
  perspectivaActual = signal<Perspectiva>('FRENTE');
  isAnimating = signal<boolean>(false);
  isLoading = signal<boolean>(true);
  isVideoPlaying = signal<boolean>(false);
  isFullscreen = signal<boolean>(false);
  /** El póster permanece visible (z-index) hasta que el video confirma frame compuesto */
  posterOculto = signal<boolean>(false);

  // Obtenemos los pisos sincronizados desde el servicio (JSON + Firebase)
  edificioCompleto = this.buildingService.edificioPisos;
  pisoActual = signal<Floor | null>(null);

  currentPoster = signal<string>(this.assetPoster('intro.webp'));
  currentVideoUrl = signal<string>('');

  mostrarInfo = false;
  svgInfo = false;
  infoSeleccionada!: InfoDepto;

  mostrarOverlay = computed(() => this.estadoActual() === 'ADENTRO' && !this.isAnimating());

  /** Intro de entrada al edificio: T2 → 1s → T. Mientras corre, el usuario no puede elegir piso. */
  introEnCurso = signal<boolean>(false);

  // Contornos clickeables del edificio por perspectiva (coords en lienzo 1920x1080)
  private readonly contornosEdificio: Record<Perspectiva, { d: string; x: number; y: number }> = {
    FRENTE: {
      d: 'M0.519043 63.0045L30.519 789.005L146.019 855.005L338.019 720.005L362.019 48.0045L306.019 44.0045V8.00452L264.019 0.504517L190.019 8.00452V44.0045L0.519043 63.0045Z',
      x: 778, y: 151
    },
    DERECHA: {
      d: 'M0.513 34.5L18.513 735L234.013 840.5L336.013 784.5L358.013 0.5H222.513V34.5H0.513Z',
      x: 783, y: 158
    },
    IZQUIERDA: {
      d: 'M355.014 52.5018L328.014 785.502L224.014 840.502L11.0144 743.002L8.51443 532.502L17.0144 528.502L0.514435 5.5018L49.5144 0.501801L120.514 5.5018V37.5018L355.014 52.5018Z',
      x: 782, y: 156
    },
    DETRAS: {
      d: 'M0.515104 44.5012L21.5151 750.001L139.015 805.501L336.015 685.501L354.015 33.0012L237.015 27.0012L187.515 31.0012V5.00122L136.515 0.501221L55.0151 5.00122V44.5012H0.515104Z',
      x: 781, y: 165
    }
  };

  contornoEdificio = computed(() => this.contornosEdificio[this.perspectivaActual()]);

  mostrarZonaEntrada = computed(() => this.estadoActual() === 'NAVEGANDO_360' && !this.isAnimating());

  zonaHover = signal<boolean>(false);
  mobileConfirmado = signal<boolean>(false);
  private esTactil = window.matchMedia('(hover: none)').matches;

  // Carrusel de renders (botón Galería)
  galeriaAbierta = signal<boolean>(false);
  tourAbierto = signal<boolean>(false);
  videosAbiertos = signal<boolean>(false);
  readonly imagenesRender: string[] = [
    'fotos/galeria-general/A-Render Principal Modificado (2).webp',
    'fotos/galeria-general/B-Render Secundario Modificado (1).webp',
    'fotos/galeria-general/C-Render Peatonal (1) (1).webp',
    'fotos/galeria-general/Copia de D-Render Terraza (1) (1).webp',
    'fotos/galeria-general/Copia de F-Render Interiro Quincho (1) (1).webp',
    'fotos/galeria-general/AP-IMG-3-v2-FULL-SIZE.webp',
    'fotos/galeria-general/T4 004 (1) (1).webp',
    'fotos/galeria-general/alto p ia 2-expanded.webp'
  ];

  /** Lista que muestra el carrusel de Galería (la general o la del piso actual). */
  imagenesGaleria = signal<string[]>(this.imagenesRender);

  /** Los pisos con Galería propia son E, PB y T (no T2 ni los numéricos). */
  esPisoConGaleria(): boolean {
    const nombre = this.pisoActual()?.nombre;
    return nombre === 'E' || nombre === 'PB' || nombre === 'T';
  }

  /** Botón de Galería del top-bar: estando en un piso muestra las imágenes
   *  de ESE piso (renders/E|PB|T vía data.json); en el360, las generales. */
  abrirGaleria() {
    if (this.estadoActual() === 'ADENTRO') {
      this.imagenesGaleria.set(this.pisoActual()?.imagenes ?? []);
    } else {
      this.imagenesGaleria.set(this.imagenesRender);
    }
    this.galeriaAbierta.set(true);
  }

  /** Galería desde el menú lateral: siempre los renders generales. */
  abrirGaleriaGeneral() {
    this.imagenesGaleria.set(this.imagenesRender);
    this.galeriaAbierta.set(true);
  }

  // Tour 360 (menú hamburguesa) y videos del menú
  readonly imagenesTour360: string[] = [
    'fotos/tour360/Planta Monoambiaente.webp',
    'fotos/tour360/Planta Monoambiaente_A01.webp',
    'fotos/tour360/Planta Monoambiaente_B01.webp',
    'fotos/tour360/Planta Dpto 1 Dormitorio_A01.webp',
    'fotos/tour360/Planta Dpto 1 Dormitorio_A02.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios A01.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios A02.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios_B01.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios_B02.webp'
  ];

  readonly videosMenu: string[] = [
    'videos/videos-menu/ALTO PANORAMA T4 ANIMACION.mp4',
    'videos/videos-menu/ALTO PANORAMA T4 ANIMACION VERTICAL.mp4',
    'videos/videos-menu/Alto Panorama - video showroom (2).mp4'
  ];


  private get esTemaOscuro(): boolean {
    return this.themeService.currentTheme() === 'dark';
  }

  private assetVideo(nombre: string): string {
    // Ejemplo con carpeta por tema: assets/videos/dark/home_derecha.mp4
    const carpeta = this.esTemaOscuro ? 'dark/' : '';
    return `${this.pathVideos}${carpeta}${nombre}`;
  }

  protected assetPoster(nombre: string): string {
    // Ejemplo con sufijo para paradas: home_dark.webp o Satelital/webp/Top_01_dark.webp
    if (!this.esTemaOscuro) return `${this.pathFotos}${nombre}`;
    const dot = nombre.lastIndexOf('.');
    return dot === -1
      ? `${this.pathFotos}${nombre}_dark`
      : `${this.pathFotos}${nombre.slice(0, dot)}_dark${nombre.slice(dot)}`;
  }

  private readonly introVideoActivo: boolean = true;
  /** Se pone en true1s después de terminar de cargar la página (ver ngOnInit). */
  portadaLista = signal(false);
  mostrarIntroVideo = computed(() =>
    this.introVideoActivo && this.portadaLista() &&
    this.estadoActual() === 'INICIO' && !this.isVideoPlaying()
  );
  /** La portada se está yendo: fundido hacia el video de transición (intro.mp4). */
  portadaSaliendo = signal(false);
  /** Evita repetir la despedida mientras el video de transición sigue en INICIO. */
  private portadaDespidio = false;
  /** Velo blanco: suaviza el corte video (fondo nítido) ↔ plano de T (fondo blanco). */
  veloTop = signal(false);
  private veloTimer: ReturnType<typeof setTimeout> | null = null;
  private veloSeguro: ReturnType<typeof setTimeout> | null = null;

  onIntroCanPlay(video: HTMLVideoElement) {
    if (video.paused) {
      video.muted = true;
      video.play().catch(() => {});
    }
  }

  // Recomendación de orientación (solo mobile) al llegar al top
  recomendacionOrientacion = signal<boolean>(false);
  private recomendacionTimer: ReturnType<typeof setTimeout> | null = null;

  private mostrarRecomendacionOrientacion() {
    this.recomendacionOrientacion.set(true);
    if (this.recomendacionTimer) clearTimeout(this.recomendacionTimer);
    this.recomendacionTimer = setTimeout(() => {
      this.recomendacionOrientacion.set(false);
      this.recomendacionTimer = null;
    }, 6000);
  }

  private cancelarRecomendacionOrientacion() {
    if (this.recomendacionTimer) {
      clearTimeout(this.recomendacionTimer);
      this.recomendacionTimer = null;
    }
    this.recomendacionOrientacion.set(false);
  }

  private posterBaseActual(): string {
    if (this.estadoActual() === 'INICIO') return 'intro.webp';
    if (this.estadoActual() === 'ADENTRO') return 'Satelital/webp/Top_01.webp';
    switch (this.perspectivaActual()) {
      case 'DERECHA': return 'home_derecha.webp';
      case 'IZQUIERDA': return 'home_izquierda.webp';
      case 'DETRAS': return 'detras.webp';
      default: return 'home.webp';
    }
  }
  constructor() {

    effect(() => {
      this.themeService.currentTheme(); // dispara al cambiar light/dark
      this.precargarPosters360();
      if (!this.isAnimating() && !this.isVideoPlaying()) {
        const base = this.posterBaseActual();
        this.currentPoster.set(this.assetPoster(base));
      }
    });

    effect(() => {
      const llegoAlTop = this.mostrarOverlay();
      const enPortrait = window.matchMedia('(orientation: portrait)').matches;
      if (llegoAlTop && this.esTactil && enPortrait) {
        this.mostrarRecomendacionOrientacion();
      } else {
        this.cancelarRecomendacionOrientacion();
      }
    });

    // Si el usuario gira el teléfono, la recomendación ya cumplió: ocultar
    window.matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
      if (!e.matches) this.cancelarRecomendacionOrientacion();
    });

    // Al entrar al 360 (o volver a él) re-precachamos: refresca la caché HTTP
    // (max-age=600 en GH Pages) y garantiza pósters listos para la próxima flecha
    effect(() => {
      if (this.estadoActual() === 'NAVEGANDO_360') {
        this.precargarPosters360();
      }
    });

    // Portada → intro.mp4: cuando el video de transición arranca (sigue en
    // INICIO hasta que termina), la portada se despide con un fundido de0.6s
    // en vez de cortarse de golpe. `portadaDespidio` evita repetir el fundido
    // mientras ese mismo video sigue reproduciéndose; se rearma en reposo.
    effect(() => {
      if (!this.isVideoPlaying()) {
        this.portadaDespidio = false;
      } else if (
        this.estadoActual() === 'INICIO' &&
        this.portadaLista() &&
        !this.portadaDespidio
      ) {
        this.portadaDespidio = true;
        this.portadaSaliendo.set(true);
        setTimeout(() => this.portadaSaliendo.set(false), 600);
      }
    });



  }

  ngOnInit() {
    // Al terminar de cargar la página: quita la carga y,1s después,
    // habilita la portada en video (00_Portada.mp4).
    const listo = () => {
      this.isLoading.set(false);
      setTimeout(() => this.portadaLista.set(true), 1000);
    };
    const img = new Image();
    img.onload = () => setTimeout(listo, 400);
    img.onerror = listo;
    img.src = this.currentPoster();

    // Warm-up: precarga los pósters del 360 en idle (cubre también la transición de intro)
    this.precargarPosters360();
  }

  abrirMenuPrincipal() {
    this.isSidenavOpen.set(true);
  }

  onMenuInicio() {
    if (this.isAnimating()) return;
    if (this.estadoActual() !== 'INICIO') {
      this.volverAtras();
    }
  }



  // --- MÉTODOS DE VIDEO Y NAVEGACIÓN (Se mantienen igual) ---
  private ejecutarSecuencia(pasos: VideoStep[]) {
    if (this.isAnimating()) return;
    this.zonaHover.set(false);
    this.mobileConfirmado.set(false);
    this.videoQueue = pasos;
    this.isAnimating.set(true);
    this.reproducirSiguienteDeLaCola();
  }

  private async reproducirSiguienteDeLaCola() {
    if (this.videoQueue.length === 0) {
      this.isAnimating.set(false);
      this.isVideoPlaying.set(false);
      this.posterOculto.set(false);
      this.pasoEnReproduccion = null;
      return;
    }

    const paso = this.videoQueue.shift()!;
    this.pasoEnReproduccion = paso;
    this.targetPosterForEnd = this.assetPoster(paso.poster);

    this.isVideoPlaying.set(false);
    this.posterOculto.set(false);
    this.revealToken++; // invalida rVFC pendientes del paso anterior
    this.esperandoInicioVideo = true;

    // 1) Esperamos la foto de destino (máx. 2s) ANTES de arrancar el video.
    //    Garantiza que al revelar al final del video el póster ya esté en caché:
    //    sin 2da descarga y sin flash de imagen equivocada/negra.
    await Promise.race([
      this.mediaCache.cargarPoster(this.targetPosterForEnd).catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);

    // Si durante la espera la secuencia fue reemplazada, no arrancamos nada
    if (this.pasoEnReproduccion !== paso) return;

    // 2) Recién ahora asignamos la URL del video y lo reproducimos
    this.currentVideoUrl.set(this.assetVideo(paso.video));
    this.esperandoInicioVideo = true;
    this.cdr.detectChanges();

    if (this.videoElement) {
      const videoNode = this.videoElement.nativeElement;
      videoNode.currentTime = 0;

      videoNode.play().then(() => {
        if (this.pasoEnReproduccion === paso) {
          this.perspectivaActual.set(paso.targetPerspectiva);
        }
      }).catch(e => console.error('Autoplay bloqueado o error al reproducir:', e));
    }
  }

  private precargarPosters360() {
    const paradas = [
      'home.webp',
      'home_derecha.webp',
      'home_izquierda.webp',
      'Satelital/webp/Top_01.webp',
    ];
    const urls = paradas.map(p => this.assetPoster(p));
    const cargar = () => this.mediaCache.precargarPosters(urls);

    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(() => cargar(), { timeout: 3000 });
    } else {
      setTimeout(cargar, 1000);
    }
  }


  /** Velo blanco del top: entra rápido para cubrir el corte; se suelta cuando
   *  ya se ve el contenido de destino. El seguro evita una pantalla blanca
   *  eterna si el video de destino no llega a arrancar. */
  private activarVeloTop() {
    this.veloTop.set(true);
    if (this.veloSeguro) clearTimeout(this.veloSeguro);
    this.veloSeguro = setTimeout(() => this.veloTop.set(false), 3000);
  }

  private soltarVeloTop(ms = 350) {
    if (this.veloSeguro) {
      clearTimeout(this.veloSeguro);
      this.veloSeguro = null;
    }
    if (this.veloTimer) clearTimeout(this.veloTimer);
    this.veloTimer = setTimeout(() => {
      this.veloTop.set(false);
      this.veloTimer = null;
    }, ms);
  }

  onVideoTimeUpdate() {
    if (!this.videoElement || !this.pasoEnReproduccion) return;

    const videoNode = this.videoElement.nativeElement;

    // Cerca del final del video de entrada al top: el velo blanco entra ANTES
    // del corte (el plano de T tiene fondo blanco) para que no se note.
    if (
      this.pasoEnReproduccion.targetState === 'ADENTRO' &&
      videoNode.duration && !videoNode.paused &&
      videoNode.currentTime > videoNode.duration - 0.4
    ) {
      this.activarVeloTop();
    }

    // 1. Revelado: el video pasa a visible, pero el póster sigue ENCIMA
    //    (z-index) hasta que el browser confirma con requestVideoFrameCallback
    //    que un frame ya fue compuesto → jamás se ve el video en negro.
    if (this.esperandoInicioVideo && videoNode.currentTime > 0.05) {
      this.esperandoInicioVideo = false;
      this.isVideoPlaying.set(true);
      this.revelarVideoCuandoPintado(videoNode);
      // Primer frame: si hay velo blanco (salida del top), se suelta ya —
      // el fundido blanco → video nítido es la transición de salida.
      if (this.veloTop()) this.soltarVeloTop(0);
      return;
    }

    // 2. Puntero de la foto de destino: se cambia el src del <img> mientras
    //    está oculto. El corte al final ocurre en onVideoEnded (sin
    //    anticipación: el video se reproduce completo, sin perder continuidad).
    if (!this.esperandoInicioVideo && videoNode.duration && !videoNode.paused) {
      this.currentPoster.set(this.targetPosterForEnd);
    }

  }

  /**
   * Mantiene el póster visible por encima del video recién revelado hasta que
   * el browser confirma (requestVideoFrameCallback) que compuso un frame. Si el
   * browser no lo soporta, retira el póster a los 150ms (sigue cubriendo el
   * video mientras tanto).
   */
  private revelarVideoCuandoPintado(videoNode: HTMLVideoElement): void {
    const token = ++this.revealToken;
    const confirmar = () => {
      if (token === this.revealToken) {
        this.posterOculto.set(true);
      }
    };
    const v = videoNode as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };
    if (typeof v.requestVideoFrameCallback === 'function') {
      v.requestVideoFrameCallback(confirmar);
    } else {
      setTimeout(confirmar, 150);
    }
  }
  /*
  onVideoTimeUpdate() {
    if (!this.esperandoInicioVideo || !this.videoElement || !this.pasoEnReproduccion) return;

    // Apenas el video emite su primer fotograma real (currentTime > 0.001),
    // ocultamos la foto estática de inmediato para revelar el video sin demora.
    if (this.videoElement.nativeElement.currentTime > 0.001) {
      this.esperandoInicioVideo = false;
      this.isVideoPlaying.set(true); // Esto quita la clase .hidden al video y la oculta al poster

      if (this.posterTimeoutRef) clearTimeout(this.posterTimeoutRef);
    }
  }

   */

  onVideoEnded() {
    const llegoAlTop = this.pasoEnReproduccion?.targetState === 'ADENTRO';
    if (this.pasoEnReproduccion) {
      // Corte final seco en el frame exacto: la foto de destino ya estaba
      // cargada y apuntando desde el bloque 2, así que es un cambio de
      // contenido casi imperceptible (el video termina en la misma escena).
      this.currentPoster.set(this.targetPosterForEnd);
      this.isVideoPlaying.set(false);
      this.posterOculto.set(false);
      this.estadoActual.set(this.pasoEnReproduccion.targetState);
    }

    // Velo blanco (llegada al top): se mantiene un instante tras el corte y
    // luego se suelta, revelando el plano de T con el overlay ya fundiéndose.
    if (llegoAlTop) {
      this.activarVeloTop();
      this.soltarVeloTop(350);
    }

    // Pasamos al siguiente paso en la cola sin esperas
    this.reproducirSiguienteDeLaCola();
  }


  iniciarDescubrimiento() {
    this.ejecutarSecuencia([
      { video: 'intro.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' }
    ]);
  }

  girarDerecha() {
    if (this.perspectivaActual() === 'FRENTE') {
      this.ejecutarSecuencia([{ video: 'home_derecha.mp4', poster: 'home_derecha.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DERECHA' }]);
    } else if (this.perspectivaActual() === 'IZQUIERDA') {
      this.ejecutarSecuencia([{ video: 'home_izquierda_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' }]);
    } else if (this.perspectivaActual() === 'DERECHA') {
      this.ejecutarSecuencia([{ video: 'derecha_detras.mp4', poster: 'detras.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DETRAS' }]);
    } else if (this.perspectivaActual() === 'DETRAS') {
      this.ejecutarSecuencia([{ video: 'detras_izquierda.mp4', poster: 'home_izquierda.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'IZQUIERDA' }]);
    }
  }

  girarIzquierda() {
    if (this.perspectivaActual() === 'FRENTE') {
      this.ejecutarSecuencia([{ video: 'home_izquierda.mp4', poster: 'home_izquierda.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'IZQUIERDA' }]);
    } else if (this.perspectivaActual() === 'DERECHA') {
      this.ejecutarSecuencia([{ video: 'home_derecha_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' }]);
    } else if (this.perspectivaActual() === 'IZQUIERDA') {
      this.ejecutarSecuencia([{ video: 'izquierda_detras.mp4', poster: 'detras.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DETRAS' }]);
    } else if (this.perspectivaActual() === 'DETRAS') {
      this.ejecutarSecuencia([{ video: 'detras_derecha.mp4', poster: 'home_derecha.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DERECHA' }]);
    }
  }

  entrarEdificio() {
    const sequence: VideoStep[] = [];
    if (this.perspectivaActual() === 'DERECHA') {
      sequence.push({ video: 'derecha_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    } else if (this.perspectivaActual() === 'IZQUIERDA') {
      sequence.push({ video: 'izquierda_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    } else if (this.perspectivaActual() === 'FRENTE') {
      sequence.push({ video: 'home_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    } else if (this.perspectivaActual() === 'DETRAS') {
      sequence.push({ video: 'detras_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    }
    const pisos = this.edificioCompleto();
    if (pisos.length > 0) {
      const pisoDefault = pisos.find(f => f.nombre === 'T') || pisos[0];
      this.pisoActual.set(pisoDefault);
    }
    this.ejecutarSecuencia(sequence);
  }

  onEdificioClick() {
    if (this.esTactil && !this.mobileConfirmado()) {
      this.mobileConfirmado.set(true);
      return;
    }
    this.entrarEdificio();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: Event) {
    if (!this.mobileConfirmado()) return;
    const el = e.target as Element | null;
    if (el && el.closest('.zona-entrada')) return;
    this.mobileConfirmado.set(false);
    this.zonaHover.set(false);
  }

  volverAtras() {
    // Salir del top: velo blanco para enmascarar el corte plano (fondo
    // blanco) → video (fondo nítido); se suelta en el primer frame del video.
    if (this.estadoActual() === 'ADENTRO') this.activarVeloTop();
    const sequence: VideoStep[] = [];
    if (this.estadoActual() === 'ADENTRO') {
      sequence.push({ video: 'top_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
    } else if (this.estadoActual() === 'NAVEGANDO_360') {
      if (this.perspectivaActual() === 'DERECHA') {
        sequence.push({ video: 'home_derecha_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
      } else if (this.perspectivaActual() === 'IZQUIERDA') {
        sequence.push({ video: 'home_izquierda_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
      } else if (this.perspectivaActual() === 'DETRAS') {
        sequence.push({ video: 'detras_derecha.mp4', poster: 'home_derecha.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
        sequence.push({ video: 'home_derecha_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
      }
      sequence.push({ video: 'intro_reverse.mp4', poster: 'intro.webp', targetState: 'INICIO', targetPerspectiva: 'FRENTE' });
    }
    this.ejecutarSecuencia(sequence);
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        this.isFullscreen.set(true);
      }).catch(e => console.error(e));
    } else {
      document.exitFullscreen().then(() => {
        this.isFullscreen.set(false);
      });
    }
  }

  // Al seleccionar un apartamento, cargamos sus datos estáticos y el estado actualizado
  abrirDetalle(apto: Apartment) {
    this.svgInfo = true;
    this.mostrarInfo = true;
    this.modoPisoInfo = false;
    this.infoSeleccionada = {
      ...apto.datosEstaticos,
      disponibilidad: apto.disponibilidadText || apto.estado
    };
  }

  /** Modal de un piso especial (E/PB/T): solo Galería + Recorrido 3D.
   *  La galería muestra las mismas imágenes que el botón del360 (piso.imagenes);
   *  el recorrido se abre igual que el de los deptos con piso.planta3D (iframe). */
  modoPisoInfo = false;

  abrirDetallePiso(piso: Floor | null) {
    if (!piso) return;
    this.infoSeleccionada = {
      titulo: piso.nombre,
      edificio: '',
      piso: piso.nombre,
      tipologia: '',
      metrosCuadrados: 0,
      banios: 0,
      dormitorios: 0,
      lavadero: false,
      balcon: false,
      cochera: false,
      fotoTitulo: '',
      imagenes: piso.imagenes ?? [],
      plano: '',
      planta3D: piso.planta3D ?? ''
    };
    this.modoPisoInfo = true;
    this.svgInfo = true;
    this.mostrarInfo = true;
  }

  abrirInfo() {
    this.mostrarInfo = true;
  }

  cerrarInfo() {
    this.mostrarInfo = false;
  }

  // Método dedicado para manejar el cambio de piso seleccionado
  onFloorChanged(nuevoPiso: Floor) {
    // Durante la intro de entrada (T2 → 1s → T) la elección de piso está
    // bloqueada: recién después de aterrizar en T el usuario puede elegir.
    if (this.introEnCurso()) return;
    this.pisoActual.set({ ...nuevoPiso });
    this.cdr.detectChanges(); // Forzamos la detección de cambios
  }

  private targetPosterForEnd: string = '';
  private esperandoInicioVideo = false;
  private videoQueue: VideoStep[] = [];
  private pasoEnReproduccion: VideoStep | null = null;
  private revealToken = 0;
}
