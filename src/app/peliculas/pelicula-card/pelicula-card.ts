import { Component, input, output } from '@angular/core';
import { Pelicula } from '../../core/models/pelicula.model';

// Componente visual reutilizable para la tarjeta de pelicula en cartelera.
// Muestra el poster, titulo, clasificacion, generos y cucarda de Top 3 o preventa.
@Component({
  imports: [],
  selector: 'app-pelicula-card',
  styleUrl: './pelicula-card.css',
  templateUrl: './pelicula-card.html',
})
export class PeliculaCard {
  // Input obligatorio con los datos de la pelicula a renderizar
  pelicula = input.required<Pelicula>();

  // Input opcional que indica si pertenece al Top 3 de mas taquilleras
  esTop = input<boolean>(false);

  // Evento que notifica al componente padre cuando el usuario hace clic en la tarjeta
  seleccionada = output<Pelicula>();

  // Emite el evento con la pelicula elegida
  verDetalle(): void {
    this.seleccionada.emit(this.pelicula());
  }
}
