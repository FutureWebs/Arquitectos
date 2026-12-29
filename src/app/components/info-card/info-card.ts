import { Component, Input, Output, EventEmitter, OnChanges, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { GaleriaImagenes } from '../tabs/galeria-imagenes/galeria-imagenes';
import { Planos } from '../tabs/planos/planos';
import { Informacion } from '../tabs/informacion/informacion';
import { InfoDepto } from '../../models/info-depto';

@Component({
  selector: 'app-info-card',
  standalone: true,
  imports: [CommonModule, MatIconModule, GaleriaImagenes, Planos, Informacion],
  templateUrl: './info-card.html',
  styleUrl: './info-card.css'
})
export class InfoCard implements OnChanges {
  @Input() info!: InfoDepto;
  @Input() visible = false;
  /** Modal de piso especial (E/PB/T): solo Galería + Recorrido 3D. */
  @Input() modoPiso = false;
  @Output() close = new EventEmitter<void>();
  @Output() open = new EventEmitter<void>();

  activeTab: 'informacion' | 'galeria' | 'planos' = 'informacion';

  ngOnChanges(changes: SimpleChanges) {
    if ((changes['visible'] && this.visible) || changes['info'] || changes['modoPiso']) {
      // En modo piso (E/PB/T) se abre directo en Galería (no hay Información)
      this.activeTab = this.modoPiso ? 'galeria' : 'informacion';
    }
  }

  selectTab(tab: 'informacion' | 'galeria' | 'planos') {
    this.activeTab = tab;
  }

  recorrido3DAbierto = false;
  /** URL confiable para el iframe del recorrido (NG0904: el src de un iframe
   *  requiere TrustedResourceUrl — sin esto Angular descarta el valor). */
  planta3DSegura: SafeResourceUrl | null = null;
  private sanitizer = inject(DomSanitizer);

  abrirRecorrido3D() {
    if (this.info?.planta3D) {
      // El recorrido se abre en un modal con iframe (ya no en otra pestaña)
      this.planta3DSegura = this.sanitizer.bypassSecurityTrustResourceUrl(this.info.planta3D);
      this.recorrido3DAbierto = true;
    }
  }

  cerrarRecorrido3D() {
    this.recorrido3DAbierto = false;
  }

  toggle() {
    if (this.visible) {
      this.close.emit();
    } else {
      this.open.emit();
    }
  }

  onClose() {
    this.close.emit();
  }
}
