import { Component,input,output } from '@angular/core';
import { Pelicula } from '../../core/models/pelicula.model';

@Component({
  imports: [],
  selector: 'app-pelicula-card',
  styleUrl: './pelicula-card.css',
  templateUrl: './pelicula-card.html',
})

export class PeliculaCard {
  // 1. Input obligatorio: la película a mostrar
  pelicula = input.required<Pelicula>();
  // 2. Input opcional: si es del Top 3 para ponerle la cucarda roja
  esTop = input<boolean>(false);
  // 3. Output: avisa al componente padre cuando el usuario hace clic en la película
  seleccionada = output<Pelicula>();
  // Método que dispara el evento
  verDetalle(): void {
    this.seleccionada.emit(this.pelicula());
  }
}
