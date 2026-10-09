import { Component, computed, signal, inject, OnInit, OnDestroy } from '@angular/core';
import { PeliculaStore } from '../../pelicula.store';
import { PeliculaCard } from '../pelicula-card/pelicula-card';
import { Router } from '@angular/router';
import { Pelicula } from '../../core/models/pelicula.model';
import { AuthService } from '../../core/services/auth';
import { CompraStore } from '../../core/services/compra.store';

@Component({
  imports: [PeliculaCard],
  selector: 'app-cartelera',
  styleUrl: './cartelera.css',
  templateUrl: './cartelera.html',
})
export class Cartelera implements OnInit, OnDestroy {
  protected readonly store = inject(PeliculaStore);
  private readonly router = inject(Router);
  readonly authService = inject(AuthService);
  private readonly compraStore = inject(CompraStore);

  private focusHandler = () => {
    this.store.load();
  };

  constructor() {
    this.compraStore.limpiarCarrito();
  }

  async ngOnInit(): Promise<void> {
    this.compraStore.limpiarCarrito();
    this.store.load();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.focusHandler);
    }
    const rol = await this.authService.obtenerRol();
    if (rol === 'EMPLEADO') {
      this.router.navigate(['/perfil']);
      return;
    }
    if (rol === 'ADMIN') {
      this.router.navigate(['/admin']);
      return;
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.focusHandler);
    }
  }

  // Atajos directos a las Signals del Store
  protected readonly peliculas = this.store.peliculas;
  protected readonly topPeliculas = this.store.topPeliculas;
  protected readonly cargando = this.store.cargando;

  // RN-11: Películas en Preventa
  readonly peliculasPreventa = computed(() => {
    return this.peliculas().filter(p => p.en_preventa === true);
  });

  // RF-09: Próximos Estrenos (excluye preventas y estrenos ya disponibles)
  readonly proximosEstrenos = computed(() => {
    const hoyStr = new Date().toISOString().split('T')[0];
    return this.peliculas().filter(p => !p.en_preventa && p.fecha_estreno && p.fecha_estreno > hoyStr);
  });

  // Alertas de estreno (RF-09, RF-27)
  alertasSuscritas = signal<Set<string>>(new Set<string>());
  mensajeAlerta = signal<string | null>(null);

  // 1. Signal para el texto que escribe el usuario en el buscador
  terminoBusqueda = signal<string>('');

  // 2. Signal para el género seleccionado (por defecto 'TODOS')
  generoSeleccionado = signal<string>('TODOS');

  // 3. Computed Signal para obtener la lista única de géneros disponibles
  generosDisponibles = computed(() => {
    const todosLosGeneros = this.peliculas().flatMap((p) => p.generos);
    return ['TODOS', ...new Set(todosLosGeneros)];
  });

  // 4. Computed Signal: filtra cartelera regular (excluyendo preventas y próximos estrenos)
  peliculasFiltradas = computed(() => {
    const termino = this.terminoBusqueda().toLowerCase().trim();
    const genero = this.generoSeleccionado();
    const hoyStr = new Date().toISOString().split('T')[0];

    return this.peliculas().filter((p) => {
      // Excluir preventas y próximos estrenos de la cartelera general
      if (p.en_preventa) return false;
      if (p.fecha_estreno && p.fecha_estreno > hoyStr) return false;

      // Coincidencia por título
      const coincideTitulo = p.titulo.toLowerCase().includes(termino);
      // Coincidencia por género (o si eligió 'TODOS')
      const coincideGenero =
        genero === 'TODOS' || p.generos.includes(genero);
      return coincideTitulo && coincideGenero;
    });
  });

  // Métodos para actualizar las señales cuando el usuario interactúa
  onBuscar(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    this.terminoBusqueda.set(input.value);
  }

  onSeleccionarGenero(genero: string): void {
    this.generoSeleccionado.set(genero);
  }

  onPeliculaSeleccionada(pelicula: Pelicula): void {
    this.router.navigate(['/pelicula', pelicula.id]);
  }

  // Suscripción a alertas de estreno (RF-09)
  toggleAlerta(pelicula: Pelicula, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }

    if (!this.authService.estaAutenticado()) {
      this.router.navigate(['/login']);
      return;
    }

    const setActual = new Set(this.alertasSuscritas());
    if (setActual.has(pelicula.id)) {
      setActual.delete(pelicula.id);
      this.mensajeAlerta.set(`Alerta cancelada para "${pelicula.titulo}".`);
    } else {
      setActual.add(pelicula.id);
      this.mensajeAlerta.set(`Te avisaremos apenas se habiliten las funciones de "${pelicula.titulo}".`);
    }
    this.alertasSuscritas.set(setActual);
    setTimeout(() => this.mensajeAlerta.set(null), 3500);
  }

  estaSuscrito(peliculaId: string): boolean {
    return this.alertasSuscritas().has(peliculaId);
  }

  formatearFechaEstreno(fechaStr?: string): string {
    if (!fechaStr) return 'Próximamente';
    const partes = fechaStr.split('-');
    if (partes.length === 3) {
      const meses = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
      const dia = partes[2];
      const mesIndex = parseInt(partes[1], 10) - 1;
      return `${dia} ${meses[mesIndex] || ''}`;
    }
    return fechaStr;
  }
}
