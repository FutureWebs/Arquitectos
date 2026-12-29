import {Component, EventEmitter, inject, Input, Output} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {ThemeService} from '../../services/theme.service';
@Component({
  selector: 'app-top-bar',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './top-bar.component.html',
  styleUrls: ['./top-bar.component.css']
})
export class TopBarComponent {
  // Inputs para controlar la visibilidad y estados de cada botón según el "momento" de la web
  @Input() mostrarMenuBtn: boolean = true;
  @Input() mostrarBackBtn: boolean = true;
  @Input() mostrarFullscreenBtn: boolean = true;
  @Input() mostrarActionBtns: boolean = false; // Ubicación (solo en home/360)
  @Input() mostrarGaleriaBtn: boolean = false; // Galería (360 y pisos)
  @Input() galeriaDeshabilitada: boolean = false; // Galería en pisos sin imágenes (E/PB/T)
  @Input() isBlocked: boolean = false; // Desactiva todos los botones (ej: durante animaciones)
  @Input() isFullscreen: boolean = false;

  // Outputs para emitir las acciones al componente padre
  @Output() menuClicked = new EventEmitter<void>();
  @Output() backClicked = new EventEmitter<void>();
  @Output() fullscreenToggled = new EventEmitter<void>();
  @Output() galleryClicked = new EventEmitter<void>();

  themeService = inject(ThemeService);
  ubicacionUrl = 'https://maps.app.goo.gl/N3P3VjhsurUdVeBo8';

  onMenuClick() {
    this.menuClicked.emit();
  }

  onBackClick() {
    this.backClicked.emit();
  }

  toggleFullscreen() {
    this.fullscreenToggled.emit();
  }

  onGalleryClick() {
    this.galleryClicked.emit();
  }

  toggleTheme(event: MouseEvent) {
    const nextTheme = this.themeService.current === 'light' ? 'dark' : 'light';
    this.themeService.setTheme(nextTheme, { animate: true, event: event });
  }

}
